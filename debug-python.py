"""Use python3 -m pdb debug-python.py HANDLER EVENT.json [EXPORT]. No timeout."""
import importlib.util
import json
from pathlib import Path
import sys

if not 3 <= len(sys.argv) <= 4:
    raise ValueError("Usage: python3 -m pdb debug-python.py HANDLER EVENT.json [EXPORT]")
spec = importlib.util.spec_from_file_location("pair_worker", Path(__file__).parent / "adapters/python_worker.py")
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)
event_path = Path(sys.argv[2])
if event_path.stat().st_size > 262_144:
    raise ValueError("event exceeds byte limit")
value = worker.invoke({"handler": str(Path(sys.argv[1]).resolve()), "event": json.loads(event_path.read_text(encoding="utf-8")),
                       "exportName": sys.argv[3] if len(sys.argv) == 4 else "lambda_handler", "deadline": 2**53 - 1})
print(json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2))
