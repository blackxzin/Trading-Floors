package io.github.blackxzin.tradingfloors.engine;

import org.yaml.snakeyaml.DumperOptions;
import org.yaml.snakeyaml.LoaderOptions;
import org.yaml.snakeyaml.Yaml;
import org.yaml.snakeyaml.constructor.SafeConstructor;
import org.yaml.snakeyaml.representer.Representer;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Markdown notes of the agents. Works without Obsidian. Paths are built from server ids only, stay inside the
 * vault root and never follow symlinks; external text is neutralised before it is written.
 */
public class VaultService {

    private static final Pattern SAFE_REF = Pattern.compile("^[A-Za-z0-9_\\-]+(/[A-Za-z0-9_\\-]+)*\\.md$");

    public record Note(String noteRef, Map<String, Object> frontmatter, String markdown, String obsidianUri) {
    }

    private final Path root;

    public VaultService(Path root) {
        this.root = root.toAbsolutePath().normalize();
    }

    Path resolve(String ref) {
        if (ref == null || ref.length() > 300 || !SAFE_REF.matcher(ref).matches()) {
            throw new IllegalArgumentException("Invalid note reference");
        }
        Path p = root.resolve(ref).normalize();
        if (!p.startsWith(root)) {
            throw new IllegalArgumentException("Invalid note reference");
        }
        for (Path cur = p; cur != null && !cur.equals(root); cur = cur.getParent()) {
            if (Files.isSymbolicLink(cur)) {
                throw new IllegalArgumentException("Invalid note reference");
            }
        }
        return p;
    }

    /** Plain text only: no HTML, wiki embeds, code fences (dataview) or Templater tags. */
    public static String clean(String text) {
        if (text == null) {
            return "";
        }
        return text.replaceAll("\\r\\n?", "\n").replace("<", "‹").replace(">", "›").replace("![", "! [")
                .replaceAll("\\[(?=\\[)", "[ ").replaceAll("`{3,}|~{3,}", "'''")
                .replace("`=", "' =").replace("`$=", "' $=");
    }

    private static Yaml yaml() {
        DumperOptions options = new DumperOptions();
        options.setDefaultFlowStyle(DumperOptions.FlowStyle.BLOCK);
        options.setAllowUnicode(true);
        return new Yaml(new SafeConstructor(new LoaderOptions()), new Representer(options), options);
    }

    public void write(String ref, Map<String, Object> frontmatter, String body) {
        Path target = resolve(ref);
        try {
            Files.createDirectories(target.getParent());
            Path tmp = Files.createTempFile(target.getParent(), ".note-", ".tmp");
            Files.writeString(tmp, "---\n" + yaml().dump(frontmatter) + "---\n\n" + body);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Appends a line to a diary note, creating it with frontmatter first. Repeated lines are not duplicated. */
    public void append(String ref, Map<String, Object> frontmatter, String line) {
        Path target = resolve(ref);
        try {
            if (!Files.exists(target, LinkOption.NOFOLLOW_LINKS)) {
                write(ref, frontmatter, "");
            }
            if (!Files.readString(target).contains(line + "\n")) {
                Files.writeString(target, line + "\n", StandardOpenOption.APPEND);
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Note as visible at {@code now}: hidden without {@code conhecido_em}, before it, before its last
     * {@code atualizado_em}, or when it belongs to another replay session.
     */
    public Optional<Note> read(String ref, Instant now, String sessionId) {
        Path p;
        try {
            p = resolve(ref);
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
        if (!Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) {
            return Optional.empty();
        }
        try {
            if (Files.size(p) > 256 * 1024) {
                return Optional.empty();
            }
            String text = Files.readString(p);
            int end = text.startsWith("---\n") ? text.indexOf("\n---\n", 4) : -1;
            if (end < 0) {
                return Optional.empty();
            }
            Object loaded = yaml().load(text.substring(4, end));
            if (!(loaded instanceof Map<?, ?> map)) {
                return Optional.empty();
            }
            Map<String, Object> front = new LinkedHashMap<>();
            map.forEach((k, v) -> front.put(String.valueOf(k), v instanceof java.util.Date d ? d.toInstant().toString() : v));
            for (String key : List.of("conhecido_em", "atualizado_em")) {
                Object v = front.get(key);
                if (v == null && key.equals("atualizado_em")) {
                    continue;
                }
                if (v == null || Instant.parse(String.valueOf(v)).isAfter(now)) {
                    return Optional.empty();
                }
            }
            if (front.get("sessao") != null && !front.get("sessao").equals(sessionId)) {
                return Optional.empty();
            }
            String uri = "obsidian://open?path=" + URLEncoder.encode(p.toString(), StandardCharsets.UTF_8).replace("+", "%20");
            return Optional.of(new Note(ref, front, text.substring(end + 5).strip(), uri));
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }
}
