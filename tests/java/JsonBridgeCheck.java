import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class JsonBridgeCheck {
    private static void check(boolean value) { if (!value) throw new AssertionError("JSON bridge mismatch"); }
    public static void main(String[] args) {
        Map<?, ?> parsed = (Map<?, ?>) MiniJson.parse("{\"s\":\"🌎\\n\\u0000\",\"n\":-1.25e2,\"values\":[true,false,null]}");
        check(parsed.get("s").equals("🌎\n\u0000"));
        check(((BigDecimal) parsed.get("n")).compareTo(new BigDecimal("-125")) == 0);
        check(((List<?>) parsed.get("values")).size() == 3);
        check(MiniJson.parse(MiniJson.stringify(parsed)).equals(parsed));
        String[] bad = {"", "01", "1.", "1e", "+1", "NaN", "1e999", "true false", "[1,]", "{\"x\":1,}", "{\"x\":1,\"x\":2}", "\"\\ud800\"", "\"\\udc00\"", "\"\\uZZZZ\"", "\"line\nfeed\"", "[".repeat(42) + "0" + "]".repeat(42)};
        for (String text : bad) {
            boolean rejected = false; try { MiniJson.parse(text); } catch (IllegalArgumentException expected) { rejected = true; }
            check(rejected);
        }
        for (Object value : new Object[]{Double.NaN, Map.of(1, "invalid key"), new Object(), "\ud800"}) {
            boolean rejected = false; try { MiniJson.stringify(value); } catch (IllegalArgumentException expected) { rejected = true; }
            check(rejected);
        }
        List<Object> cycle = new ArrayList<>(); cycle.add(cycle);
        boolean rejected = false; try { MiniJson.stringify(cycle); } catch (IllegalArgumentException expected) { rejected = true; }
        check(rejected);
        System.out.println("JSON bridge boundary checks passed");
    }
}
