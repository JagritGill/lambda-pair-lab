import java.io.PrintWriter;
import java.io.StringWriter;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.LinkedHashMap;
import java.util.Map;

public final class LambdaPairWorker {
    private static String clipped(String text, int limit) {
        int end = Math.min(text.length(), limit);
        if (end > 0 && end < text.length() && Character.isHighSurrogate(text.charAt(end - 1))) end--;
        return text.substring(0, end);
    }
    public static void main(String[] args) throws Exception {
        Map<String, Object> envelope = new LinkedHashMap<>();
        try {
            var request = (Map<?, ?>) MiniJson.parse(Files.readString(Path.of(args[0]), StandardCharsets.UTF_8));
            String[] target = ((String) request.get("exportName")).split("::", -1);
            Class<?> type = Class.forName(target[0]);
            var method = type.getMethod(target[1], Map.class);
            Object receiver = Modifier.isStatic(method.getModifiers()) ? null : type.getConstructor().newInstance();
            if (!(request.get("event") instanceof Map)) throw new IllegalArgumentException("Java adapter requires a JSON object event");
            Object value = method.invoke(receiver, request.get("event"));
            envelope.put("ok", true); envelope.put("value", value);
            // Validate before choosing the success result.
            if (MiniJson.stringify(envelope).getBytes(StandardCharsets.UTF_8).length > 262144) throw new IllegalArgumentException("handler response exceeds 262144 bytes");
        } catch (Throwable caught) {
            Throwable error = caught instanceof InvocationTargetException && caught.getCause() != null ? caught.getCause() : caught;
            StringWriter stack = new StringWriter(); error.printStackTrace(new PrintWriter(stack));
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("name", error.getClass().getSimpleName());
            details.put("message", clipped(String.valueOf(error.getMessage()), 4096));
            details.put("stack", clipped(stack.toString(), 16384));
            envelope.clear(); envelope.put("ok", false); envelope.put("error", details);
        }
        Files.writeString(Path.of(args[1]), MiniJson.stringify(envelope), StandardCharsets.UTF_8, StandardOpenOption.CREATE_NEW);
        System.out.flush(); System.err.flush(); System.exit(0);
    }
}
