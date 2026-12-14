"""Service connector registry and deterministic handlers for SpiffWorkflow AsyncServiceTasks."""

from __future__ import annotations

import inspect
from collections.abc import Callable
from typing import Any

ConnectorHandler = Callable[[dict[str, Any], dict[str, Any]], Any]


class ConnectorRegistry:
    """Registry routing AsyncServiceTask execution by (service_connector_type, action_key)."""

    def __init__(self) -> None:
        self._handlers: dict[tuple[str, str], ConnectorHandler] = {}
        self._register_builtins()

    def register(
        self,
        service_connector_type: str,
        action_key: str,
        handler: ConnectorHandler,
    ) -> None:
        """Registers a handler for a given connector type and action key."""
        self._handlers[(service_connector_type, action_key)] = handler

    def get(
        self,
        service_connector_type: str,
        action_key: str,
    ) -> ConnectorHandler | None:
        """Returns the registered handler, or None if not found."""
        return self._handlers.get((service_connector_type, action_key))

    def list_descriptors(self) -> list[dict[str, Any]]:
        """Returns normalized connector descriptors for local/degraded catalog discovery."""
        descriptors: list[dict[str, Any]] = []
        for (conn_type, action_key), handler in sorted(self._handlers.items()):
            descriptors.append(
                {
                    "actionKey": action_key,
                    "scriptPath": f"local/{action_key.replace('.', '/')}",
                    "summary": action_key,
                    "description": (handler.__doc__ or "").strip(),
                    "workerTag": conn_type,
                    "dispatchMode": "sync",
                    "inputSchema": {"type": "object", "properties": {}},
                }
            )
        return descriptors

    def execute(
        self,
        service_connector_type: str,
        action_key: str,
        input_payload: dict[str, Any],
        context: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Executes a registered handler synchronously.

        Raises KeyError if no handler is registered for the (service_connector_type, action_key).
        """
        handler = self.get(service_connector_type, action_key)
        if not handler:
            raise KeyError(
                f"No connector handler registered for ({service_connector_type!r}, {action_key!r})"
            )

        ctx = context or {}
        sig = inspect.signature(handler)
        if len(sig.parameters) == 1:
            result = handler(input_payload)  # type: ignore[call-arg]
        else:
            result = handler(input_payload, ctx)

        if not isinstance(result, dict):
            return {"result": result}
        return result

    def _register_builtins(self) -> None:
        """Registers deterministic handlers for md_avatar_autofit.bpmn."""
        # 1. DCC mesh inspection worker
        self.register(
            "external_worker",
            "dcc.inspect_avatar_mesh",
            self._handle_inspect_avatar_mesh,
        )
        # 2. SLA cleanup notification
        self.register(
            "send_event",
            "notify.cleanup_sla",
            self._handle_notify_cleanup_sla,
        )
        # 3. Support escalation notification
        self.register(
            "send_event",
            "notify.support_escalation",
            self._handle_notify_support_escalation,
        )

    @staticmethod
    def _handle_inspect_avatar_mesh(
        payload: dict[str, Any],
        context: dict[str, Any],
    ) -> dict[str, Any]:
        """Inspects avatar mesh and returns deterministic compact summary."""
        return {
            "inspect_summary": {
                "vertex_count": 12500,
                "non_manifold_edges": 0,
                "watertight": True,
            },
            "inspect_report_uri": "s3://assets/avatars/mesh_inspect_report.json",
        }

    @staticmethod
    def _handle_notify_cleanup_sla(
        payload: dict[str, Any],
        context: dict[str, Any],
    ) -> dict[str, Any]:
        """Fires SLA notification for overdue avatar cleanup."""
        return {
            "notified": True,
            "event": "cleanup_sla_notified",
            "reason": payload.get("reason", "Overdue clean up"),
        }

    @staticmethod
    def _handle_notify_support_escalation(
        payload: dict[str, Any],
        context: dict[str, Any],
    ) -> dict[str, Any]:
        """Escalates workflow failure or loop limit to studio support."""
        return {
            "notified": True,
            "ticket_id": "SUPP-12345",
            "escalated": True,
            "failure_reason": payload.get(
                "failure_reason", "Exceeded max loops or unresolved geometry"
            ),
        }


DEFAULT_CONNECTOR_REGISTRY = ConnectorRegistry()
