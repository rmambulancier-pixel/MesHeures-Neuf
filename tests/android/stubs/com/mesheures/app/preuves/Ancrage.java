package com.mesheures.app.preuves;
/* V40 · E1 : stub de test (Ancrage.kt est en Kotlin, compilé par Gradle). Enregistre le dernier appel. */
public final class Ancrage {
    public static String dernier;
    public static String planifier(android.content.Context c, String json) { dernier = json; return json != null && json.contains("\"empreinte\"") ? "ok" : "refus:contenu non conforme (empreinte seule)"; }
    public static String etat(android.content.Context c) { return "{\"dernier\":null,\"fichier\":null,\"erreur\":null}"; }
}
