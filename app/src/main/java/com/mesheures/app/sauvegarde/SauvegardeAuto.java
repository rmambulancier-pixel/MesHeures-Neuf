package com.mesheures.app.sauvegarde;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * V38.0.0 : sauvegarde automatique chiffrée vers un emplacement choisi une fois (sélecteur Android, Google Drive compris).
 * Droit d'écriture durable (takePersistableUriPermission) ; réécriture du même fichier à chaque sauvegarde.
 * Le chiffrement est fait par l'application (WebCrypto) : ce code refuse tout contenu qui n'est pas une sauvegarde chiffrée.
 */
public final class SauvegardeAuto {
    private SauvegardeAuto() { }

    static final String PREFS = "mh_sauvegarde";
    public static final String NOM_PROPOSE = "MesHeures-sauvegarde-auto.json";

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** Intention du sélecteur : création (ou choix) du fichier de sauvegarde. */
    public static Intent intentionChoix() {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("application/json");
        i.putExtra(Intent.EXTRA_TITLE, NOM_PROPOSE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        return i;
    }

    /** Retour du sélecteur : droit durable, nom affiché. */
    public static boolean enregistrer(Context c, Uri uri, int flags) {
        if (uri == null) return false;
        ContentResolver cr = c.getContentResolver();
        try {
            cr.takePersistableUriPermission(uri, flags & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION));
        } catch (SecurityException e) {
            com.mesheures.app.diagnostic.Journal.w("MesHeuresSauvegarde", "droit durable refusé : écriture limitée à cette session", e);
        }
        String nom = NOM_PROPOSE;
        try (Cursor cur = cr.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cur != null && cur.moveToFirst()) { String n = cur.getString(0); if (n != null && !n.isEmpty()) nom = n; }
        } catch (RuntimeException e) { /* nom par défaut */ }
        prefs(c).edit().putString("uri", uri.toString()).putString("nom", nom).putString("erreur", "").apply();
        return true;
    }

    public static String etat(Context c) {
        SharedPreferences p = prefs(c);
        String u = p.getString("uri", "");
        return SauvegardePlan.etat(u != null && !u.isEmpty(), p.getString("nom", ""), p.getLong("ok", 0L), p.getString("erreur", ""));
    }

    /** Écrit la sauvegarde chiffrée ; renvoie "" si réussi, sinon la raison (affichée par l'application). */
    public static synchronized String ecrire(Context c, String contenu) {
        String refus = SauvegardePlan.refus(contenu);
        if (refus != null) return refus;
        SharedPreferences p = prefs(c);
        String u = p.getString("uri", "");
        if (u == null || u.isEmpty()) return "aucun emplacement choisi";
        Uri uri = Uri.parse(u);
        byte[] octets = contenu.getBytes(StandardCharsets.UTF_8);
        String erreur = null;
        for (String mode : new String[]{"wt", "w"}) {   /* « wt » tronque ; certains fournisseurs n'acceptent que « w » */
            try (OutputStream out = c.getContentResolver().openOutputStream(uri, mode)) {
                if (out == null) throw new java.io.IOException("flux indisponible");
                out.write(octets);
                out.flush();
                erreur = null;
                break;
            } catch (Exception e) {
                erreur = e.getClass().getSimpleName() + (e.getMessage() == null ? "" : " : " + e.getMessage());
            }
        }
        if (erreur == null) erreur = SauvegardePlan.relecture(octets, relire(c, uri, octets.length));   /* V40.1 : vérifiée */
        if (erreur == null) {
            p.edit().putLong("ok", System.currentTimeMillis()).putString("erreur", "").apply();
            return "";
        }
        p.edit().putString("erreur", erreur).apply();
        com.mesheures.app.diagnostic.Journal.e("MesHeuresSauvegarde", "écriture : " + erreur);
        return erreur;
    }

    /** Relit le fichier écrit (au plus la taille attendue + 1 octet, pour voir un reste) ; null si illisible. */
    static byte[] relire(Context c, Uri uri, int attendu) {
        try (java.io.InputStream in = c.getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(Math.max(16, attendu));
            byte[] t = new byte[16384]; int n;
            while ((n = in.read(t)) > 0) { b.write(t, 0, n); if (b.size() > attendu) break; }
            return b.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    /** Arrêt : le droit durable est rendu, l'emplacement oublié (le fichier déjà écrit reste où il est). */
    public static void oublier(Context c) {
        SharedPreferences p = prefs(c);
        String u = p.getString("uri", "");
        if (u != null && !u.isEmpty()) {
            try {
                c.getContentResolver().releasePersistableUriPermission(Uri.parse(u), Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            } catch (RuntimeException e) { /* droit déjà rendu */ }
        }
        p.edit().clear().apply();
    }
}
