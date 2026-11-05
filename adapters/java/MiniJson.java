import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** Small bounded JSON bridge for generic Map handlers; no POJO mapping. */
public final class MiniJson {
    private static final Pattern NUMBER = Pattern.compile("-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?");
    private final String source;
    private int at;
    private int nodes;
    private MiniJson(String source) { this.source = source; }
    public static Object parse(String source) {
        if (source.length() > 524288) throw new IllegalArgumentException("JSON input too large");
        MiniJson parser = new MiniJson(source);
        Object value = parser.value(0);
        parser.space();
        if (parser.at != source.length()) throw parser.error();
        return value;
    }
    private IllegalArgumentException error() { return new IllegalArgumentException("invalid JSON at offset " + at); }
    private void space() { while (at < source.length() && " \r\n\t".indexOf(source.charAt(at)) >= 0) at++; }
    private boolean take(char c) { space(); if (at < source.length() && source.charAt(at) == c) { at++; return true; } return false; }
    private Object value(int depth) {
        if (depth > 40 || ++nodes > 22000) throw new IllegalArgumentException("JSON structural limit");
        space(); if (at == source.length()) throw error();
        char c = source.charAt(at);
        if (c == '"') return string();
        if (take('{')) {
            Map<String, Object> map = new LinkedHashMap<>();
            if (take('}')) return map;
            do {
                space(); if (at == source.length() || source.charAt(at) != '"') throw error();
                String key = string();
                if (map.containsKey(key) || !take(':')) throw error();
                map.put(key, value(depth + 1));
                if (take('}')) return map;
            } while (take(','));
            throw error();
        }
        if (take('[')) {
            List<Object> list = new ArrayList<>();
            if (take(']')) return list;
            do { list.add(value(depth + 1)); if (take(']')) return list; } while (take(','));
            throw error();
        }
        for (String literal : new String[]{"true", "false", "null"}) {
            if (source.startsWith(literal, at)) {
                at += literal.length();
                return literal.equals("null") ? null : literal.equals("true");
            }
        }
        var matcher = NUMBER.matcher(source); matcher.region(at, source.length());
        if (!matcher.lookingAt() || matcher.end() - at > 128) throw error();
        String token = matcher.group(); at = matcher.end();
        BigDecimal number;
        try { number = new BigDecimal(token); } catch (NumberFormatException error) { throw error(); }
        if (!Double.isFinite(number.doubleValue()) || Math.abs((long) number.scale()) > 1000) throw error();
        return number;
    }
    private String string() {
        at++; StringBuilder out = new StringBuilder();
        while (at < source.length()) {
            char c = source.charAt(at++);
            if (c == '"') { validUnicode(out.toString()); return out.toString(); }
            if (c < 32) throw error();
            if (c == '\\') {
                if (at == source.length()) throw error();
                c = source.charAt(at++);
                switch (c) {
                    case '"', '\\', '/' -> out.append(c);
                    case 'b' -> out.append('\b'); case 'f' -> out.append('\f');
                    case 'n' -> out.append('\n'); case 'r' -> out.append('\r'); case 't' -> out.append('\t');
                    case 'u' -> {
                        if (at + 4 > source.length()) throw error();
                        String hex = source.substring(at, at + 4);
                        if (!hex.matches("[0-9a-fA-F]{4}")) throw error();
                        out.append((char) Integer.parseInt(hex, 16)); at += 4;
                    }
                    default -> throw error();
                }
            } else out.append(c);
        }
        throw error();
    }
    private static void validUnicode(String text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (Character.isHighSurrogate(c)) {
                if (++i == text.length() || !Character.isLowSurrogate(text.charAt(i))) throw new IllegalArgumentException("unpaired surrogate");
            } else if (Character.isLowSurrogate(c)) throw new IllegalArgumentException("unpaired surrogate");
        }
    }
    public static String stringify(Object value) {
        StringBuilder out = new StringBuilder(); write(value, out, 0); return out.toString();
    }
    private static void write(Object value, StringBuilder out, int depth) {
        if (depth > 40 || out.length() > 262144) throw new IllegalArgumentException("JSON output limit");
        if (value == null) out.append("null");
        else if (value instanceof Boolean) out.append(value);
        else if (value instanceof String text) {
            validUnicode(text); out.append('"');
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                if (c == '"' || c == '\\') out.append('\\').append(c);
                else if (c < 32) out.append(String.format("\\u%04x", (int)c));
                else out.append(c);
            }
            out.append('"');
        } else if (value instanceof Number number) {
            if (!Double.isFinite(number.doubleValue()) || !NUMBER.matcher(number.toString()).matches()) throw new IllegalArgumentException("non-JSON number");
            out.append(number);
        } else if (value instanceof Map<?, ?> map) {
            out.append('{'); boolean first = true;
            for (var entry : map.entrySet()) {
                if (!(entry.getKey() instanceof String)) throw new IllegalArgumentException("JSON map keys must be strings");
                if (!first) out.append(','); first = false;
                write(entry.getKey(), out, depth + 1); out.append(':'); write(entry.getValue(), out, depth + 1);
            }
            out.append('}');
        } else if (value instanceof List<?> list) {
            out.append('['); boolean first = true;
            for (Object item : list) { if (!first) out.append(','); first = false; write(item, out, depth + 1); }
            out.append(']');
        } else throw new IllegalArgumentException("handler must return JSON-compatible Map/List/scalars");
        if (out.length() > 262144) throw new IllegalArgumentException("JSON output limit");
    }
}
