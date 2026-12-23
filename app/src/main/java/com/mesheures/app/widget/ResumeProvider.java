package com.mesheures.app.widget;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Build;

import java.time.OffsetDateTime;

/**
 * Centre de commandement (Coffre#26) : content://com.mesheures.app.resume/ligne, en lecture seule, réservé à Étal et,
 * depuis V40.1.1, à Centre, l'application dédiée au centre de commandement (nom de paquet et certificat vérifiés). Rien ne sort du téléphone. Contenu : ResumeLigne (celui du widget Service).
 * V40.2.0 : content://com.mesheures.app.resume/paie, réservé à MoneyPilot : net attendu des derniers relevés (PaieAttendue).
 */
public class ResumeProvider extends ContentProvider {
    static final String ETAL_PAQUET = "fr.vintedassistant.mobile";
    /** Certificat des compilations d'Étal (docs/echange-moneypilot.md du dépôt d'Étal). */
    static final String ETAL_CERT_SHA256 = "2D2CCBDE97AEA0B61FBAB26C09CAFAA6878E9581A0FD1F90FA58382C625517D2";

    @Override public boolean onCreate() { return true; }

    /** V40.1.1 : le centre de commandement devient une application dédiée, Centre. Étal reste lecteur pour l'instant. */
    static final String CENTRE_PAQUET = "fr.centre.app";
    static final String CENTRE_CERT_SHA256 = "C67076FD165E1AE765CA0247A96CB2677C80CC564584C7105E153B48F1CADF49";

    /** Certificat attendu du lecteur (SHA-256, hexadécimal), null si ce paquet n'est pas autorisé à lire la ligne. */
    static String certificatAttendu(String paquet) {
        if (ETAL_PAQUET.equals(paquet)) return ETAL_CERT_SHA256;
        if (CENTRE_PAQUET.equals(paquet)) return CENTRE_CERT_SHA256;
        if (MONEYPILOT_PAQUET.equals(paquet)) return MONEYPILOT_CERT_SHA256;
        return null;
    }

    static byte[] octets(String hex) {
        byte[] b = new byte[hex.length() / 2];
        for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(hex.substring(2 * i, 2 * i + 2), 16);
        return b;
    }

    /** V40.2.0 : MoneyPilot lit le net attendu des derniers relevés (content://com.mesheures.app.resume/paie), rien d'autre. */
    static final String MONEYPILOT_PAQUET = "app.moneypilot";
    static final String MONEYPILOT_CERT_SHA256 = "C83F229DDEF599144FF4DB1AE285BA8E0115216FDC8463EDDB970EB021AD0CC0";

    /** Chemin autorisé pour un lecteur : « ligne » pour Étal et Centre, « paie » pour MoneyPilot seul. */
    static boolean cheminAutorise(String paquet, String chemin) {
        if ("paie".equals(chemin)) return MONEYPILOT_PAQUET.equals(paquet);
        if ("ligne".equals(chemin)) return ETAL_PAQUET.equals(paquet) || CENTRE_PAQUET.equals(paquet);
        return false;
    }

    /** Lecteur autorisé : paquet connu (Étal ou Centre) ET signé par le certificat attendu pour ce paquet. */
    static boolean lecteurDeConfiance(Context ctx, String paquet) {
        String cert = certificatAttendu(paquet);
        if (cert == null || Build.VERSION.SDK_INT < 28) return false;
        try { return ctx.getPackageManager().hasSigningCertificate(paquet, octets(cert), PackageManager.CERT_INPUT_SHA256); }
        catch (RuntimeException e) { return false; }
    }


    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        Context ctx = getContext();
        if (ctx == null) return null;
        String paquet = getCallingPackage(), chemin = uri.getLastPathSegment();
        if (!lecteurDeConfiance(ctx, paquet)) throw new SecurityException("Réservé à Étal, Centre et MoneyPilot");
        if (!cheminAutorise(paquet, chemin)) {
            if ("ligne".equals(chemin) || "paie".equals(chemin)) throw new SecurityException("Chemin non autorisé pour ce lecteur");
            return null;
        }
        MatrixCursor c = new MatrixCursor(new String[]{"json"});
        if ("paie".equals(chemin)) {
            try {
                String resume = ctx.getSharedPreferences(MhWidgetProvider.PREFS, Context.MODE_PRIVATE).getString(MhWidgetProvider.KEY_PAYLOAD, null);
                c.addRow(new Object[]{PaieAttendue.json(resume, OffsetDateTime.now().withNano(0).toString()).toString()});
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresResume", "paie", e);
            }
            return c;
        }
        try {
            WidgetModele.Vue v = MhWidgetProvider.modele(ctx, System.currentTimeMillis());
            /* V40.3.0 : détails pour Centre seul (paquet et certificat déjà vérifiés par lecteurDeConfiance) */
            c.addRow(new Object[]{ResumeLigne.json(v, OffsetDateTime.now().withNano(0).toString(), CENTRE_PAQUET.equals(paquet)).toString()});
        } catch (Exception e) {
            /* curseur vide : Étal affiche « lecture indisponible », sans chiffre */
            com.mesheures.app.diagnostic.Journal.e("MesHeuresResume", "ligne", e);
        }
        return c;
    }

    @Override public String getType(Uri uri) { return "application/json"; }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException("Lecture seule"); }
    @Override public int delete(Uri uri, String selection, String[] selectionArgs) { throw new UnsupportedOperationException("Lecture seule"); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { throw new UnsupportedOperationException("Lecture seule"); }
}
