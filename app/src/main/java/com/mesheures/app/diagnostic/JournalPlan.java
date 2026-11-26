package com.mesheures.app.diagnostic;

import java.util.ArrayList;
import java.util.List;

/**
 * V38.0.0 : journal des incidents Android, logique PURE (testable dans la JVM).
 * Une ligne par incident : « instant ms|niveau|étiquette|message ». 100 lignes au plus (les plus anciennes partent) ;
 * un incident identique au précédent n'est pas réécrit (compteur « ×n » en fin de message).
 */
public final class JournalPlan {
    private JournalPlan() { }
    public static final int MAX = 100, TXT = 400;

    static String propre(String s) { return s == null ? "" : s.replace('|', '/').replace('\n', ' ').replace('\r', ' '); }

    public static String ajouter(String journal, long t, String niveau, String tag, String message) {
        List<String> l = lignes(journal);
        String m = propre(message);
        if (m.length() > TXT) m = m.substring(0, TXT);
        String cle = propre(niveau) + "|" + propre(tag) + "|";
        if (!l.isEmpty()) {
            String d = l.get(l.size() - 1);
            int i = d.indexOf('|');
            String reste = i < 0 ? "" : d.substring(i + 1);
            String base = reste.replaceAll(" ×\\d+$", "");
            if (base.equals(cle + m)) {
                java.util.regex.Matcher x = java.util.regex.Pattern.compile(" ×(\\d+)$").matcher(reste);
                int n = x.find() ? Integer.parseInt(x.group(1)) + 1 : 2;
                l.set(l.size() - 1, t + "|" + cle + m + " ×" + n);
                return String.join("\n", l);
            }
        }
        l.add(t + "|" + cle + m);
        while (l.size() > MAX) l.remove(0);
        return String.join("\n", l);
    }

    /** Chaîne JSON (guillemets, barres obliques inverses et caractères de contrôle échappés). */
    public static String json(String s) {
        if (s == null) return "null";
        StringBuilder b = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch == '\n') b.append("\\n");
            else if (ch < 0x20) b.append(String.format("\\u%04x", (int) ch));
            else b.append(ch);
        }
        return b.append('"').toString();
    }

    public static List<String> lignes(String journal) {
        List<String> l = new ArrayList<>();
        if (journal != null) for (String x : journal.split("\n")) if (x.split("\\|", -1).length >= 4) l.add(x);
        return l;
    }
}
