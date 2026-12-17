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
 * Centre de commandement d'Étal (Coffre#26) : content://com.mesheures.app.resume/ligne, en lecture seule, réservé à
 * Étal (nom de paquet et certificat vérifiés). Rien ne sort du téléphone. Contenu : ResumeLigne (celui du widget Service).
 */
public class ResumeProvider extends ContentProvider {
    static final String ETAL_PAQUET = "fr.vintedassistant.mobile";
    /** Certificat des compilations d'Étal (docs/echange-moneypilot.md du dépôt d'Étal). */
    static final String ETAL_CERT_SHA256 = "2D2CCBDE97AEA0B61FBAB26C09CAFAA6878E9581A0FD1F90FA58382C625517D2";

    @Override public boolean onCreate() { return true; }

    static boolean etalDeConfiance(Context ctx, String paquet) {
        if (!ETAL_PAQUET.equals(paquet) || Build.VERSION.SDK_INT < 28) return false;
        byte[] empreinte = new byte[ETAL_CERT_SHA256.length() / 2];
        for (int i = 0; i < empreinte.length; i++) empreinte[i] = (byte) Integer.parseInt(ETAL_CERT_SHA256.substring(2 * i, 2 * i + 2), 16);
        try { return ctx.getPackageManager().hasSigningCertificate(paquet, empreinte, PackageManager.CERT_INPUT_SHA256); }
        catch (RuntimeException e) { return false; }
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        Context ctx = getContext();
        if (ctx == null) return null;
        if (!etalDeConfiance(ctx, getCallingPackage())) throw new SecurityException("Réservé à Étal");
        if (!"ligne".equals(uri.getLastPathSegment())) return null;
        MatrixCursor c = new MatrixCursor(new String[]{"json"});
        try {
            WidgetModele.Vue v = MhWidgetProvider.modele(ctx, System.currentTimeMillis());
            c.addRow(new Object[]{ResumeLigne.json(v, OffsetDateTime.now().withNano(0).toString()).toString()});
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
