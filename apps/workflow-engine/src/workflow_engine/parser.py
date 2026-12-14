"""Lynmio BPMN Parser and task specifications with lynmio:* extension support."""

from __future__ import annotations

import json
from typing import Any

from lxml import etree
from SpiffWorkflow.bpmn.parser.BpmnParser import BpmnParser
from SpiffWorkflow.bpmn.parser.task_parsers import ScriptTaskParser
from SpiffWorkflow.bpmn.parser.TaskParser import TaskParser
from SpiffWorkflow.bpmn.specs.defaults import (
    ManualTask,
    NoneTask,
    ScriptTask,
    ServiceTask,
    UserTask,
)

LYNMIO_NS: str = "https://lynmio.com/schema/bpmn/1.0"
BPMN_NS: str = "http://www.omg.org/spec/BPMN/20100524/MODEL"


class AsyncServiceTask(ServiceTask):
    """BPMN ServiceTask that suspends during do_engine_steps() until completed externally."""

    def __init__(self, wf_spec: Any, bpmn_id: str, **kwargs: Any) -> None:
        super().__init__(wf_spec, bpmn_id, **kwargs)
        self.manual: bool = True
        self.task_functional_class: str | None = kwargs.get("task_functional_class")
        self.service_connector_type: str | None = kwargs.get("service_connector_type")
        self.has_task_functional_class: str | None = kwargs.get("has_task_functional_class")
        self.has_service_task_implementation: str | None = kwargs.get("has_service_task_implementation")
        self.action_key: str | None = kwargs.get("action_key")
        self.max_attempts: int = kwargs.get("max_attempts", 3)
        self.instructions: str | None = kwargs.get("instructions")
        self.payload_template: Any = kwargs.get("payload_template")


class LynmioTaskParserMixin:
    """Mixin to extract lynmio:* scalar attributes and extension elements."""

    def parse_extensions(self, node: etree._Element | None = None) -> dict[str, Any]:
        target_node = self.node if node is None else node
        extensions: dict[str, Any] = {}

        # 1. Parse scalar attributes (both prefixed and QName format)
        for attr_key, attr_val in target_node.attrib.items():
            if attr_key.startswith(f"{{{LYNMIO_NS}}}"):
                local_name = attr_key[len(f"{{{LYNMIO_NS}}}"):]
                if local_name == "maxAttempts":
                    try:
                        extensions[local_name] = int(attr_val)
                    except ValueError:
                        extensions[local_name] = attr_val
                elif local_name == "isSkipable":
                    extensions[local_name] = attr_val.lower() in ("true", "1")
                else:
                    extensions[local_name] = attr_val

        # 2. Parse child elements under <bpmn:extensionElements>
        ns_map = {"bpmn": BPMN_NS, "lynmio": LYNMIO_NS}

        # Instructions
        instr_nodes = target_node.xpath(
            "./bpmn:extensionElements/lynmio:Instructions", namespaces=ns_map
        )
        if instr_nodes and instr_nodes[0].text:
            extensions["instructions"] = instr_nodes[0].text.strip()

        # PotentialOwners
        owner_nodes = target_node.xpath(
            "./bpmn:extensionElements/lynmio:PotentialOwners/lynmio:Owner/@participantId",
            namespaces=ns_map,
        )
        if owner_nodes:
            extensions["potentialOwners"] = [str(o) for o in owner_nodes]

        # FormSchema
        schema_nodes = target_node.xpath(
            "./bpmn:extensionElements/lynmio:FormSchema", namespaces=ns_map
        )
        if schema_nodes and schema_nodes[0].text:
            raw_schema = schema_nodes[0].text.strip()
            try:
                extensions["formSchema"] = json.loads(raw_schema)
            except json.JSONDecodeError:
                extensions["formSchema"] = raw_schema

        # PayloadTemplate
        payload_nodes = target_node.xpath(
            "./bpmn:extensionElements/lynmio:PayloadTemplate", namespaces=ns_map
        )
        if payload_nodes and payload_nodes[0].text:
            raw_payload = payload_nodes[0].text.strip()
            try:
                extensions["payloadTemplate"] = json.loads(raw_payload)
            except json.JSONDecodeError:
                extensions["payloadTemplate"] = raw_payload

        return extensions

    def _apply_lynmio_metadata(self, task: Any) -> None:
        extensions = getattr(task, "extensions", None)
        if extensions is None:
            extensions = self.parse_extensions()
            task.extensions = extensions
        else:
            extensions.update(self.parse_extensions())

        apply_lynmio_extensions_to_spec(task, extensions)

        # ServiceTask suspension invariant: any ServiceTask or AsyncServiceTask halts
        if isinstance(task, (ServiceTask, AsyncServiceTask)):
            task.manual = True


def _strip_ontology_prefix(val: str) -> str:
    prefix = "https://lynmio.com/ontology/"
    return val[len(prefix) :] if val.startswith(prefix) else val


def apply_lynmio_extensions_to_spec(spec: Any, extensions: dict[str, Any]) -> None:
    """Apply lynmio:* BPMN XML extensions onto a SpiffWorkflow task spec.

    Prioritizes canonical Method B attributes (hasTaskFunctionalClass,
    hasServiceTaskImplementation) while preserving backward-compatible fallbacks
    for legacy XML attributes (taskFunctionalClass, serviceConnectorType).
    """
    key_map = {
        "actionKey": "action_key",
        "maxAttempts": "max_attempts",
        "assigneeId": "actual_owner_id",
        "isSkipable": "is_skipable",
        "formSchemaKey": "form_schema_key",
        "instructions": "instructions",
        "potentialOwners": "potential_owners",
        "formSchema": "form_schema",
        "payloadTemplate": "payload_template",
    }
    for ext_key, attr_name in key_map.items():
        if ext_key in extensions:
            setattr(spec, attr_name, extensions[ext_key])

    raw_func = extensions.get("hasTaskFunctionalClass") or extensions.get("taskFunctionalClass")
    if raw_func is not None:
        spec.has_task_functional_class = raw_func
        spec.task_functional_class = _strip_ontology_prefix(str(raw_func))

    raw_impl = extensions.get("hasServiceTaskImplementation") or extensions.get("serviceConnectorType")
    if raw_impl is not None:
        spec.has_service_task_implementation = raw_impl
        spec.service_connector_type = _strip_ontology_prefix(str(raw_impl))


class LynmioTaskParser(LynmioTaskParserMixin, TaskParser):
    """TaskParser for UserTask, ServiceTask, ManualTask, and NoneTask."""

    def create_task(self) -> Any:
        task = super().create_task()
        self._apply_lynmio_metadata(task)
        return task


class LynmioScriptTaskParser(LynmioTaskParserMixin, ScriptTaskParser):
    """TaskParser for ScriptTask."""

    def create_task(self) -> Any:
        task = super().create_task()
        self._apply_lynmio_metadata(task)
        return task


class LynmioBpmnParser(BpmnParser):
    """BPMN parser registered with Lynmio extensions and AsyncServiceTask specs."""

    OVERRIDE_PARSER_CLASSES: dict[str, tuple[type, type]] = {
        f"{{{BPMN_NS}}}serviceTask": (LynmioTaskParser, AsyncServiceTask),
        f"{{{BPMN_NS}}}userTask": (LynmioTaskParser, UserTask),
        f"{{{BPMN_NS}}}manualTask": (LynmioTaskParser, ManualTask),
        f"{{{BPMN_NS}}}task": (LynmioTaskParser, NoneTask),
        f"{{{BPMN_NS}}}scriptTask": (LynmioScriptTaskParser, ScriptTask),
    }

    def add_bpmn_str(self, bpmn_str: str, filename: str | None = None) -> None:
        """Parses a BPMN XML string, ensuring safe UTF-8 decoding for lxml."""
        if isinstance(bpmn_str, str):
            # Encode to UTF-8 bytes to prevent lxml encoding declaration issues
            bpmn_bytes = bpmn_str.encode("utf-8")
            self.add_bpmn_xml(etree.fromstring(bpmn_bytes), filename)
        else:
            super().add_bpmn_str(bpmn_str, filename)
