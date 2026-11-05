import json


def lambda_handler(event, context):
    messages = [json.loads(record["body"])["message"] for record in event["Records"]]
    print("processed", len(messages), "synthetic messages")
    return {"count": len(messages), "messages": messages}
