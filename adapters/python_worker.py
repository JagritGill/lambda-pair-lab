"""Trusted Python handler in a fresh process; no AWS SDK or account access."""
import importlib.util
import inspect
import json
from pathlib import Path
import sys
import time
import traceback


class Context:
    aws_request_id = "local-pair-invocation"
    function_name = "local-handler"
    function_version = "$LATEST"
    invoked_function_arn = "arn:aws:lambda:local:000000000000:function:local-handler"
    memory_limit_in_mb = "128"
    log_group_name = "local"
    log_stream_name = "local"

    def __init__(self, deadline):
        self.deadline = deadline

    def get_remaining_time_in_millis(self):
        return max(0, int(self.deadline - time.time() * 1000))


def invoke(request):
    path = Path(request["handler"])
    sys.path.insert(0, str(path.parent))
    spec = importlib.util.spec_from_file_location("local_lambda_handler", path)
    if spec is None or spec.loader is None:
        raise ValueError("cannot load Python handler file")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    handler = getattr(module, request["exportName"])
    value = handler(request["event"], Context(request["deadline"]))
    if inspect.isawaitable(value):
        if inspect.iscoroutine(value):
            value.close()
        raise TypeError("Python handler must be synchronous")
    return value


def main():
    request = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    try:
        result = json.dumps({"ok": True, "value": invoke(request)}, ensure_ascii=True, allow_nan=False)
        if len(result.encode("utf-8")) > 262_144:
            raise ValueError("handler response exceeds 262144 bytes")
    except BaseException as error:
        result = json.dumps({"ok": False, "error": {"name": type(error).__name__,
                            "message": str(error)[:4096], "stack": traceback.format_exc()[:16384]}})
    with open(sys.argv[2], "x", encoding="utf-8") as handle:
        handle.write(result)
    # Avoid non-daemon handler threads holding the invocation open.
    import os
    sys.stdout.flush(); sys.stderr.flush()
    os._exit(0)


if __name__ == "__main__":
    main()
