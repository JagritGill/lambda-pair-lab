import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

/** No-context generic Map handler, supported by Lambda's Java handler model. */
public class EchoHandler {
    public Map<String, Object> handleRequest(Map<String, Object> event) {
        String body = (String) event.get("body");
        if (Boolean.TRUE.equals(event.get("isBase64Encoded"))) body = new String(Base64.getDecoder().decode(body), StandardCharsets.UTF_8);
        System.out.println("echo invocation");
        Map<String, Object> response = new LinkedHashMap<>();
        response.put("statusCode", 200);
        response.put("headers", Map.of("content-type", "application/json"));
        response.put("body", body);
        return response;
    }
}
