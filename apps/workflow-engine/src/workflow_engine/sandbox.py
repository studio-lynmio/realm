"""RestrictedPython sandbox and publish-time BPMN expression validator."""

from __future__ import annotations

import ast
import copy
from typing import Any

from RestrictedPython import compile_restricted_eval, compile_restricted_exec
from RestrictedPython.Eval import default_guarded_getitem, default_guarded_getiter
from RestrictedPython.Guards import (
    full_write_guard,
    guarded_iter_unpack_sequence,
    guarded_unpack_sequence,
)
from SpiffWorkflow.bpmn.exceptions import WorkflowTaskException
from SpiffWorkflow.bpmn.script_engine.python_engine import PythonScriptEngine
from SpiffWorkflow.bpmn.script_engine.python_environment import (
    BasePythonScriptEngineEnvironment,
)
from SpiffWorkflow.exceptions import SpiffWorkflowException


class SecurityError(Exception):
    """Raised when sandbox security constraints or attribute access guards are violated."""


ALLOWED_BUILTINS: dict[str, Any] = {
    "len": len,
    "min": min,
    "max": max,
    "round": round,
    "abs": abs,
    "bool": bool,
    "int": int,
    "float": float,
    "str": str,
    "list": list,
    "dict": dict,
    "any": any,
    "all": all,
    "True": True,
    "False": False,
    "None": None,
}

FORBIDDEN_NAMES: frozenset[str] = frozenset(
    {"open", "exec", "eval", "compile", "__import__"}
)


def safe_getattr(obj: Any, name: str) -> Any:
    """Blocks any dunder or underscore attribute traversal."""
    if name.startswith("_"):
        raise SecurityError(
            f"Access to private/dunder attribute '{name}' is strictly denied."
        )
    return getattr(obj, name)


def safe_inplacevar(op: str, target: Any, expr: Any) -> Any:
    """Handles in-place operators (+=, -=, etc.) safely in RestrictedPython."""
    if op == "+=":
        return target + expr
    elif op == "-=":
        return target - expr
    elif op == "*=":
        return target * expr
    elif op == "/=":
        return target / expr
    elif op == "//=":
        return target // expr
    elif op == "%=":
        return target % expr
    elif op == "**=":
        return target**expr
    raise NotImplementedError(f"In-place operator '{op}' is not supported.")


class RestrictedPythonEnvironment(BasePythonScriptEngineEnvironment):
    """Environment for RestrictedPython execution with safe builtins and guards."""

    def __init__(self, environment_globals: dict[str, Any] | None = None) -> None:
        super().__init__(environment_globals=environment_globals)
        self.guards: dict[str, Any] = {
            "__builtins__": dict(ALLOWED_BUILTINS),
            "_getattr_": safe_getattr,
            "_getitem_": default_guarded_getitem,
            "_getiter_": default_guarded_getiter,
            "_write_": full_write_guard,
            "_iter_unpack_sequence_": guarded_iter_unpack_sequence,
            "_unpack_sequence_": guarded_unpack_sequence,
            "_inplacevar_": safe_inplacevar,
        }

    def _build_globals(
        self, external_context: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        globs = copy.copy(self.guards)
        if self.globals:
            globs.update(self.globals)
        if external_context:
            globs.update(external_context)
        return globs

    def evaluate(
        self,
        expression: str,
        context: dict[str, Any],
        external_context: dict[str, Any] | None = None,
    ) -> Any:
        # Pre-validate AST
        static_validate_code(expression, mode="eval")

        compiled = compile_restricted_eval(expression, filename="<bpmn_expression>")
        if compiled.errors:
            raise SecurityError(f"Restricted evaluation error: {compiled.errors}")

        eval_globals = self._build_globals(external_context)
        eval_locals = dict(context)

        try:
            return eval(compiled.code, eval_globals, eval_locals)
        except (SecurityError, AttributeError, NameError, TypeError, ValueError):
            raise
        except Exception as exc:
            raise SecurityError(f"Evaluation error: {exc}") from exc

    def execute(
        self,
        script: str,
        context: dict[str, Any],
        external_context: dict[str, Any] | None = None,
    ) -> bool:
        # Pre-validate AST
        static_validate_code(script, mode="exec")

        compiled = compile_restricted_exec(script, filename="<bpmn_script>")
        if compiled.errors:
            raise SecurityError(f"Restricted execution error: {compiled.errors}")

        exec_globals = self._build_globals(external_context)
        exec_locals = dict(context)

        try:
            exec(compiled.code, exec_globals, exec_locals)
        except (SecurityError, AttributeError, NameError, TypeError, ValueError):
            raise
        except Exception as exc:
            raise SecurityError(f"Execution error: {exc}") from exc

        # Copy back mutated/created variables, excluding internal guards & callables
        for k, v in exec_locals.items():
            if k.startswith("_") or k in self.guards or callable(v):
                continue
            context[k] = v
        return True

    def call_service(self, context: dict[str, Any], **kwargs: Any) -> Any:
        raise NotImplementedError("Direct service calling is disabled in sandbox.")


class RestrictedPythonScriptEngine(PythonScriptEngine):
    """SpiffWorkflow PythonScriptEngine backed by RestrictedPython."""

    def __init__(self, environment: RestrictedPythonEnvironment | None = None) -> None:
        super().__init__(environment=environment or RestrictedPythonEnvironment())

    def validate(self, expression: str) -> None:
        static_validate_code(expression, mode="eval")

    def evaluate(
        self, task: Any, expression: str, external_context: dict[str, Any] | None = None
    ) -> Any:
        try:
            return self.environment.evaluate(expression, task.data, external_context)
        except (SecurityError, NameError, AttributeError) as exc:
            raise exc
        except SpiffWorkflowException as se:
            se.add_note(f"Error evaluating expression '{expression}'")
            raise se
        except Exception as exc:
            raise WorkflowTaskException(
                f"Error evaluating expression '{expression}'", task=task, exception=exc
            ) from exc

    def execute(
        self, task: Any, script: str, external_context: dict[str, Any] | None = None
    ) -> Any:
        try:
            return self.environment.execute(script, task.data, external_context or {})
        except (SecurityError, NameError, AttributeError) as exc:
            raise exc
        except Exception as err:
            wte = self.create_task_exec_exception(task, script, err)
            raise wte from err


def static_validate_code(code_str: str, mode: str = "eval") -> None:
    """Statically inspects code AST and RestrictedPython compilation for sandbox safety."""
    if not isinstance(code_str, str) or not code_str.strip():
        return

    try:
        tree = ast.parse(code_str, mode=mode)
    except SyntaxError as exc:
        raise SecurityError(f"Syntax error in expression: {exc}") from exc

    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            raise SecurityError("Import statements are strictly prohibited in sandbox.")
        if isinstance(node, ast.Name):
            if node.id.startswith("_") or node.id in FORBIDDEN_NAMES:
                raise SecurityError(f"Identifier '{node.id}' is prohibited in sandbox.")
        if isinstance(node, ast.Attribute):
            if node.attr.startswith("_"):
                raise SecurityError(
                    f"Attribute access '{node.attr}' starting with '_' is prohibited."
                )
        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and (
                node.func.id in FORBIDDEN_NAMES or node.func.id.startswith("_")
            ):
                raise SecurityError(
                    f"Call to prohibited function '{node.func.id}' in sandbox."
                )

    if mode == "eval":
        res = compile_restricted_eval(code_str, filename="<validator>")
    else:
        res = compile_restricted_exec(code_str, filename="<validator>")

    if res.errors:
        raise SecurityError(f"RestrictedPython compile validation error: {res.errors}")


def validate_bpmn_expressions(spec: Any) -> list[str]:
    """Statically validates all script tasks, gateway conditions, and timer expressions in a BPMN spec.

    Returns an empty list on full success or raises SecurityError on policy violation.
    """
    errors: list[str] = []
    task_specs = getattr(spec, "task_specs", {})

    for task_name, task_spec in task_specs.items():
        # 1. ScriptTask
        if hasattr(task_spec, "script") and task_spec.script:
            try:
                static_validate_code(task_spec.script, mode="exec")
            except SecurityError as e:
                msg = f"Task '{task_name}' script validation failed: {e}"
                errors.append(msg)

        # 2. Gateway Conditions
        if hasattr(task_spec, "cond_task_specs"):
            for cond_entry in task_spec.cond_task_specs:
                if not cond_entry:
                    continue
                cond_obj = cond_entry[0]
                if cond_obj is None:
                    continue
                # Spiff _BpmnCondition holds expression in args[0]
                expr = None
                if hasattr(cond_obj, "args") and cond_obj.args:
                    expr = cond_obj.args[0]
                elif hasattr(cond_obj, "expression"):
                    expr = cond_obj.expression
                elif isinstance(cond_obj, str):
                    expr = cond_obj

                if expr and isinstance(expr, str):
                    try:
                        static_validate_code(expr, mode="eval")
                    except SecurityError as e:
                        msg = f"Task '{task_name}' gateway condition '{expr}' failed: {e}"
                        errors.append(msg)

        # 3. Timer Event Definitions
        if hasattr(task_spec, "event_definition"):
            ev_def = task_spec.event_definition
            expr = getattr(ev_def, "expression", None)
            if expr and isinstance(expr, str):
                try:
                    static_validate_code(expr, mode="eval")
                except SecurityError as e:
                    msg = f"Task '{task_name}' timer expression '{expr}' failed: {e}"
                    errors.append(msg)

    if errors:
        raise SecurityError("\n".join(errors))
    return errors
