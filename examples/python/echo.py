import base64


def lambda_handler(event, context):
    body = base64.b64decode(event["body"], validate=True).decode("utf-8") if event["isBase64Encoded"] else event["body"]  # BREAKPOINT
    print("echo invocation")
    return {"statusCode": 200, "headers": {"content-type": "application/json"}, "body": body}
