package com.mesheures.app;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import android.content.ActivityNotFoundException;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.MediaStore;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.security.MessageDigest;
import java.util.regex.Pattern;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.util.ArrayDeque;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;

import androidx.activity.ComponentActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import android.widget.FrameLayout;
/* V37.4.1 — fenêtres de dialogue : bouton Retour et fenêtres natives aux couleurs de MesHeures */
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.drawable.GradientDrawable;
import android.text.InputType;
import android.view.View;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import java.util.concurrent.atomic.AtomicBoolean;

import com.mesheures.app.core.HybridCore;

/**
 * V36 — ancienne interface (PWA HTML/JS complète : Paie, ROMI1, Planning,
 * Analyse, Dossier probatoire...).
 *
 * Conservée tant que les écrans natifs (feature/*) ne couvrent pas
 * l'intégralité des fonctionnalités de l'ancienne interface. Ouverte
 * explicitement (bouton "Ouvrir MesHeures" du dashboard natif), jamais
 * au démarrage de l'app : voir MainActivity, qui lance toujours
 * NativeDashboardActivity en premier.
 */
public final class LegacyWebViewActivity extends ComponentActivity {

    private WebView web;
    /* V39.0.0 : zoom du texte appliqué par Android (taille de police du système), base de l'option « Texte plus grand » */
    private int zoomBase = 100;
    private HybridCore core;

    /* V37.4.1 — fenêtres de dialogue intégrées (MHDialogue) : le bouton Retour les ferme comme « Annuler » (garde-fous
     * dans DialogueRetour : le Retour n'est jamais bloqué). Thème transmis par le web pour les fenêtres natives. */
    private final DialogueRetour dialogueRetour = new DialogueRetour();
    /* V39.4.0 : l'application ne se ferme qu'au deuxième geste Retour */
    private final SortieConfirmee sortie = new SortieConfirmee();
    private OnBackPressedCallback retourQuitter;
    private OnBackPressedCallback retourDialogue;
    private volatile String dialogueThemeJson;


    private static final int REQUEST_EXPORT_FILE = 7401;
    /* V38.0.0 : emplacement de la sauvegarde automatique (sélecteur Android) */
    private static final int REQUEST_SAUVEGARDE_AUTO = 7410;

    private ByteArrayOutputStream exportBuffer;
    private String exportName;
    private String exportMime;
    /* MH JSON IMPORT FILECHOOSER V2 */
    private ValueCallback<Uri[]> mhJsonFileCallback;
    private static final int REQUEST_IMPORT_JSON = 7402;

    /* V37.2 PLANNING — prise de photo (appareil photo du système) et galerie (sélecteur de photos).
     * Aucune permission CAMERA : ACTION_IMAGE_CAPTURE confie la prise de vue à l'application appareil photo du
     * système, ce qu'Android autorise sans permission tant que l'application ne déclare pas CAMERA.
     * La photo est écrite dans le cache privé (cache/planning-capture) via le FileProvider existant, puis le web
     * en range une copie contrôlée dans files/plannings (pont planningSource*). L'original n'est jamais modifié. */
    private static final int REQUEST_PLANNING_CAMERA = 7403;
    private static final String FILE_PROVIDER = "com.mesheures.app.fileprovider";
    private File planningCaptureFile;
    private Uri planningCaptureUri;
    private volatile String planningPickStatus = "";

    /* Sources des plannings : files/plannings/<sha256>.<ext>, noms contrôlés, contenu vérifié par SHA-256. */
    private static final Pattern PLANNING_NAME = Pattern.compile("^[0-9a-f]{64}\\.(jpg|png|webp|pdf|txt)$");
    private static final Pattern PLANNING_SHA = Pattern.compile("^[0-9a-f]{64}$");
    private static final long PLANNING_MAX_BYTES = 20L * 1024L * 1024L;
    private File planningTmp;
    private FileOutputStream planningOut;
    private MessageDigest planningDigest;
    private String planningName;
    private String planningExpectedSha;
    private long planningSize;

    private File planningDir() {
        File dir = new File(getFilesDir(), "plannings");
        if (!dir.isDirectory()) dir.mkdirs();
        return dir;
    }

    private synchronized void planningAbort() {
        try { if (planningOut != null) planningOut.close(); } catch (Exception ignored) { }
        if (planningTmp != null) planningTmp.delete();
        planningOut = null; planningTmp = null; planningDigest = null; planningName = null; planningExpectedSha = null; planningSize = 0;
    }

    private static String hex(byte[] h) {
        StringBuilder sb = new StringBuilder(h.length * 2);
        for (byte b : h) sb.append(String.format("%02x", b & 0xff));
        return sb.toString();
    }

    private void deliverChooser(Uri[] results) {
        if (mhJsonFileCallback != null) {
            mhJsonFileCallback.onReceiveValue(results);
            mhJsonFileCallback = null;
        }
    }

    /* Photo : appareil photo du système. Absence d'appareil, refus et erreurs : message + annulation propre. */
    private void launchPlanningCamera() {
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) {
            planningPickStatus = "camera_absente";
            Toast.makeText(this, "Aucun appareil photo sur cet appareil.", Toast.LENGTH_LONG).show();
            deliverChooser(null);
            return;
        }
        try {
            File dir = new File(getCacheDir(), "planning-capture");
            if (!dir.isDirectory()) dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600_000L) f.delete();
            planningCaptureFile = new File(dir, "photo-" + System.currentTimeMillis() + ".jpg");
            planningCaptureUri = FileProvider.getUriForFile(this, FILE_PROVIDER, planningCaptureFile);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, planningCaptureUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            planningPickStatus = "en_cours";
            startActivityForResult(intent, REQUEST_PLANNING_CAMERA);
        } catch (ActivityNotFoundException e) {
            planningPickStatus = "camera_absente";
            Toast.makeText(this, "Aucune application appareil photo disponible.", Toast.LENGTH_LONG).show();
            deliverChooser(null);
        } catch (SecurityException e) {
            planningPickStatus = "permission_refusee";
            Toast.makeText(this, "Accès à l'appareil photo refusé.", Toast.LENGTH_LONG).show();
            deliverChooser(null);
        } catch (Exception e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresPlanning", "camera", e);
            planningPickStatus = "erreur";
            Toast.makeText(this, "Appareil photo inaccessible : " + e.getMessage(), Toast.LENGTH_LONG).show();
            deliverChooser(null);
        }
    }

    private final ArrayDeque<PendingExport> exportQueue =
            new ArrayDeque<>();

    private PendingExport activeExport;

    private static final class PendingExport {
        final String name;
        final String mime;
        final byte[] data;

        PendingExport(String name, String mime, byte[] data) {
            this.name = name;
            this.mime = mime;
            this.data = data;
        }
    }

    private void beginExport(String name, String mime) {
        exportBuffer = new ByteArrayOutputStream();
        exportName = name;
        exportMime =
                (mime == null || mime.isEmpty())
                        ? "application/octet-stream"
                        : mime;
    }

    private void appendExportText(String chunk) {
        if (exportBuffer == null || chunk == null) return;

        try {
            exportBuffer.write(
                    chunk.getBytes(
                            java.nio.charset.StandardCharsets.UTF_8
                    )
            );
        } catch (Exception e) {
            com.mesheures.app.diagnostic.Journal.e(
                    "MesHeuresExport",
                    "append text",
                    e
            );
        }
    }

    private void appendExportBase64(String base64) {
        if (exportBuffer == null || base64 == null) return;

        try {
            exportBuffer.write(
                    android.util.Base64.decode(
                            base64,
                            android.util.Base64.DEFAULT
                    )
            );
        } catch (Exception e) {
            com.mesheures.app.diagnostic.Journal.e(
                    "MesHeuresExport",
                    "append binary",
                    e
            );
        }
    }

    private boolean finishExport() {
        if (exportBuffer == null) return false;

        exportQueue.add(
                new PendingExport(
                        exportName,
                        exportMime,
                        exportBuffer.toByteArray()
                )
        );

        exportBuffer = null;
        exportName = null;
        exportMime = null;

        launchNextExport();

        return true;
    }

    private void launchNextExport() {
        if (activeExport != null || exportQueue.isEmpty()) {
            return;
        }

        activeExport = exportQueue.removeFirst();

        try {
            Intent intent =
                    new Intent(Intent.ACTION_CREATE_DOCUMENT);

            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(activeExport.mime);
            intent.putExtra(
                    Intent.EXTRA_TITLE,
                    activeExport.name
            );

            startActivityForResult(
                    intent,
                    REQUEST_EXPORT_FILE
            );

        } catch (Exception e) {
            com.mesheures.app.diagnostic.Journal.e(
                    "MesHeuresExport",
                    "create document",
                    e
            );

            Toast.makeText(
                    this,
                    "Impossible d'ouvrir l'enregistrement",
                    Toast.LENGTH_LONG
            ).show();

            activeExport = null;
            launchNextExport();
        }
    }

    private final class MesHeuresAndroidBridge {

        /* V37.4.1 — le web signale l'ouverture / la fermeture d'une fenêtre MHDialogue. */
        @JavascriptInterface
        public void dialogueEtat(boolean ouvert) {
            runOnUiThread(() -> {
                dialogueRetour.etat(ouvert);
                if (retourDialogue != null) retourDialogue.setEnabled(ouvert);
            });
        }

        /* V40 · E1 — ancrage du coffre de preuves : empreinte seule, validée côté natif avant tout envoi. */
        @JavascriptInterface
        public String ancrerPreuves(String json) {
            try { return com.mesheures.app.preuves.Ancrage.planifier(LegacyWebViewActivity.this, json); }
            catch (Throwable e) { return "refus:" + e.getClass().getSimpleName(); }
        }

        @JavascriptInterface
        public String etatAncrage() {
            try { return com.mesheures.app.preuves.Ancrage.etat(LegacyWebViewActivity.this); }
            catch (Throwable e) { return "{}"; }
        }

        /* V39.5.0 — couleurs Material You du téléphone (fond d'écran), Android 14 et plus ; "" sinon. */
        @JavascriptInterface
        public String couleursSysteme() {
            try {
                final android.content.res.Resources res = getResources();
                return CouleursSysteme.json(android.os.Build.VERSION.SDK_INT, nom -> {
                    int id = res.getIdentifier(nom, "color", "android");
                    return id == 0 ? null : getColor(id);
                });
            } catch (Throwable e) {
                return "";
            }
        }

        /* V39.4.0 — onglet affiché (déjà envoyé par app-v30.js à chaque changement d'écran) : hors de l'Accueil, le geste
           Retour ramène à l'écran précédent ; sur l'Accueil, il propose la fermeture. */
        @JavascriptInterface
        public void setCurrentTab(String onglet) {
            final boolean ailleurs = onglet != null && !onglet.isEmpty() && !"home".equals(onglet);
            runOnUiThread(() -> sortie.navigation(ailleurs));
        }

        /* V37.4.1 — couleurs du thème courant (clair / sombre) pour les fenêtres natives restantes. */
        @JavascriptInterface
        public void dialogueTheme(String json) {
            dialogueThemeJson = json;
        }

        @JavascriptInterface
        public boolean beginFileExport(
                String name,
                String mime
        ) {
            beginExport(name, mime);
            return true;
        }

        @JavascriptInterface
        public void appendFileExportChunk(
                String chunk
        ) {
            appendExportText(chunk);
        }

        @JavascriptInterface
        public boolean finishFileExport() {
            return finishExport();
        }

        @JavascriptInterface
        public boolean beginBinaryFileExport(
                String name,
                String mime
        ) {
            beginExport(name, mime);
            return true;
        }

        @JavascriptInterface
        public void appendBinaryFileExportChunk(
                String base64
        ) {
            appendExportBase64(base64);
        }

        @JavascriptInterface
        public boolean finishBinaryFileExport() {
            return finishExport();
        }

        /* MH NATIVE PRINT — impression via android.print.PrintManager.
         * Le web appelle ce pont dès qu'il existe (app-roadmap.js, app-dossier.js,
         * app-v33-assistant.js) ; sans lui, il retombe sur window.open()+print(),
         * qui ne crée pas de vraie fenêtre (multi-fenêtres jamais activé côté
         * WebView) et se contente de remplacer l'app en place — jamais un vrai PDF.
         */
        @JavascriptInterface
        public void printHtml(String html) {
            if (html == null) return;
            runOnUiThread(() -> startPrintJob(html));
        }

        /* MH WIDGET BRIDGE — le web appelle updateWidgetData(json) à chaque
         * rafraîchissement (app-pwa.js, app-v33-assistant.js) en s'attendant à
         * ce que ce pont existe. Sans lui, le JSON n'est jamais écrit dans les
         * SharedPreferences que MhWidgetProvider lit — le widget reste figé sur
         * sa dernière valeur connue (ou une valeur par défaut), quelle que soit
         * la fréquence à laquelle Android déclenche son cycle de 30 minutes :
         * onUpdate() n'a jamais rien de neuf à afficher.
         */
        /* V37.2 PLANNING — écriture contrôlée d'une source (original ou texte extrait) dans files/plannings.
         * Nom imposé « <sha256>.<ext> » (jamais de chemin fourni), 20 Mo au plus, SHA-256 des octets reçus vérifié. */
        @JavascriptInterface
        public synchronized boolean planningSourceBegin(String name, String expectedSha256) {
            planningAbort();
            if (name == null || expectedSha256 == null || !PLANNING_NAME.matcher(name).matches() || !PLANNING_SHA.matcher(expectedSha256).matches()) return false;
            try {
                File dir = planningDir();
                planningTmp = File.createTempFile("source-", ".part", dir);
                planningOut = new FileOutputStream(planningTmp);
                planningDigest = MessageDigest.getInstance("SHA-256");
                planningName = name;
                planningExpectedSha = expectedSha256;
                planningSize = 0;
                return true;
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresPlanning", "begin", e);
                planningAbort();
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean planningSourceAppend(String base64) {
            if (planningOut == null || base64 == null) return false;
            try {
                byte[] part = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                planningSize += part.length;
                if (planningSize > PLANNING_MAX_BYTES) { planningAbort(); return false; }
                planningDigest.update(part);
                planningOut.write(part);
                return true;
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresPlanning", "append", e);
                planningAbort();
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean planningSourceFinish() {
            if (planningOut == null || planningTmp == null) return false;
            try {
                planningOut.flush();
                planningOut.close();
                planningOut = null;
                String got = hex(planningDigest.digest());
                if (!got.equals(planningExpectedSha)) { planningAbort(); return false; }
                File dest = new File(planningDir(), planningName);
                if (dest.isFile()) { planningAbort(); return true; }           // même nom = même empreinte : déjà conservé
                boolean ok = planningTmp.renameTo(dest);
                if (!ok) { planningAbort(); return false; }
                planningTmp = null;
                planningAbort();
                return true;
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresPlanning", "finish", e);
                planningAbort();
                return false;
            }
        }

        @JavascriptInterface
        public boolean planningSourceExists(String name) {
            if (name == null || !PLANNING_NAME.matcher(name).matches()) return false;
            return new File(planningDir(), name).isFile();
        }

        /* Appelé seulement après confirmation explicite de l'utilisateur (onglet Prévu). */
        @JavascriptInterface
        public boolean planningSourceDelete(String name) {
            if (name == null || !PLANNING_NAME.matcher(name).matches()) return false;
            File f = new File(planningDir(), name);
            return f.isFile() && f.delete();
        }

        /* Raison du dernier choix sans fichier : annule, camera_absente, permission_refusee, erreur. */
        @JavascriptInterface
        public String planningLastPickStatus() {
            return planningPickStatus == null ? "" : planningPickStatus;
        }

        @JavascriptInterface
        public void updateWidgetData(String json) {
            if (json == null) return;
            try {
                getSharedPreferences(
                        com.mesheures.app.widget.MhWidgetProvider.PREFS,
                        MODE_PRIVATE
                ).edit()
                        .putString(com.mesheures.app.widget.MhWidgetProvider.KEY_PAYLOAD, json)
                        .apply();
                com.mesheures.app.widget.MhWidgetProvider.refreshAll(LegacyWebViewActivity.this);
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresWidget", "updateWidgetData", e);
            }
        }

        /* V37.6.0 (lot 2) — services programmés : le web transmet les échéances, Android règle l'alarme exacte et notifie.
         * Aucune journée n'est écrite ici : le JavaScript rattrape les échéances à l'ouverture (rapprocher()). */
        @JavascriptInterface
        public void programmationSync(String lignes) {
            try {
                com.mesheures.app.programmation.ProgrammationNative.synchroniser(LegacyWebViewActivity.this, lignes);
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "programmationSync", e);
            }
        }

        /* V40.1 (E5) — alertes de limites de la journée (amplitude, travail effectif, 48 h) calculées par le web ; Android
         * les notifie à l'heure, même application fermée. Aucune journée écrite. */
        @JavascriptInterface
        public void limitesSync(String lignes) {
            try {
                com.mesheures.app.programmation.ProgrammationNative.synchroniserLimites(LegacyWebViewActivity.this, lignes);
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "limitesSync", e);
            }
        }

        /* V38.0.0 — actions faites hors de l'application (boutons de la notification et du widget) : journal lu, appliqué
         * aux journées par le JavaScript, puis acquitté. actionsAjouter : mêmes boutons depuis l'application. */
        @JavascriptInterface
        public String actionsLire() {
            try {
                return com.mesheures.app.programmation.ProgrammationNative.actionsLire(LegacyWebViewActivity.this);
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "actionsLire", e);
                return "";
            }
        }

        @JavascriptInterface
        public void actionsAcquitter(String lignes) {
            try {
                com.mesheures.app.programmation.ProgrammationNative.actionsAcquitter(LegacyWebViewActivity.this, lignes);
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "actionsAcquitter", e);
            }
        }

        @JavascriptInterface
        public void actionsAjouter(String k, String type) {
            try {
                if (type != null && type.length() == 1 && "PR".indexOf(type.charAt(0)) >= 0)
                    com.mesheures.app.programmation.ProgrammationNative.action(LegacyWebViewActivity.this, k, type.charAt(0));
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "actionsAjouter", e);
            }
        }

        /* V38.0.0 — sauvegarde automatique chiffrée : emplacement choisi une fois, réécrit ensuite (le chiffrement est fait
         * par le JavaScript ; SauvegardeAuto refuse tout contenu non chiffré). */
        /* V38.0.0 — rapport de diagnostic : état Android (lecture seule) et journal des incidents Android. */
        @JavascriptInterface
        public String diagnosticAndroid() {
            try { return com.mesheures.app.diagnostic.DiagnosticAndroid.etat(LegacyWebViewActivity.this); }
            catch (Exception e) { return "{\"erreur\":" + com.mesheures.app.diagnostic.JournalPlan.json(String.valueOf(e)) + "}"; }
        }

        /* V39.0.0 — option « Texte plus grand » : 100, 115 ou 130 %, en plus de la taille de police du système. */
        @JavascriptInterface
        public int texteTaille() {
            try { return com.mesheures.app.affichage.AffichagePlan.choix(getSharedPreferences(com.mesheures.app.affichage.AffichagePlan.PREFS, MODE_PRIVATE).getInt(com.mesheures.app.affichage.AffichagePlan.CLE_TEXTE, 100)); }
            catch (Exception e) { return 100; }
        }

        @JavascriptInterface
        public void texteTailleRegler(int choix) {
            final int c = com.mesheures.app.affichage.AffichagePlan.choix(choix);
            try { getSharedPreferences(com.mesheures.app.affichage.AffichagePlan.PREFS, MODE_PRIVATE).edit().putInt(com.mesheures.app.affichage.AffichagePlan.CLE_TEXTE, c).apply(); }
            catch (Exception e) { com.mesheures.app.diagnostic.Journal.e("MesHeuresAffichage", "texteTailleRegler", e); }
            runOnUiThread(LegacyWebViewActivity.this::appliquerTexte);
        }

        @JavascriptInterface
        public void journalNatifVider() {
            try { com.mesheures.app.diagnostic.Journal.vider(LegacyWebViewActivity.this); } catch (Exception ignore) { }
        }

        @JavascriptInterface
        public void sauvegardeChoisir() {
            runOnUiThread(() -> {
                try {
                    startActivityForResult(com.mesheures.app.sauvegarde.SauvegardeAuto.intentionChoix(), REQUEST_SAUVEGARDE_AUTO);
                } catch (Exception e) {
                    com.mesheures.app.diagnostic.Journal.e("MesHeuresSauvegarde", "sélecteur", e);
                    Toast.makeText(LegacyWebViewActivity.this, "Impossible d'ouvrir le choix de l'emplacement", Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public String sauvegardeEtat() {
            try { return com.mesheures.app.sauvegarde.SauvegardeAuto.etat(LegacyWebViewActivity.this); }
            catch (Exception e) { com.mesheures.app.diagnostic.Journal.e("MesHeuresSauvegarde", "état", e); return "0|||"; }
        }

        @JavascriptInterface
        public String sauvegardeEcrire(String contenu) {
            try { return com.mesheures.app.sauvegarde.SauvegardeAuto.ecrire(LegacyWebViewActivity.this, contenu); }
            catch (Exception e) { com.mesheures.app.diagnostic.Journal.e("MesHeuresSauvegarde", "écriture", e); return String.valueOf(e.getMessage()); }
        }

        @JavascriptInterface
        public void sauvegardeOublier() {
            try { com.mesheures.app.sauvegarde.SauvegardeAuto.oublier(LegacyWebViewActivity.this); }
            catch (Exception e) { com.mesheures.app.diagnostic.Journal.e("MesHeuresSauvegarde", "arrêt", e); }
        }

        @JavascriptInterface
        public String programmationStatut() {
            try {
                return com.mesheures.app.programmation.ProgrammationNative.statut(LegacyWebViewActivity.this);
            } catch (Exception e) {
                com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "programmationStatut", e);
                return "";
            }
        }

        /* V39.3.2 : feuille de route enregistrée directement dans Téléchargements › amplitude semaine (sans impression).
         * Réponse : window.MHRoadmap.retour(id, ok, texte). */
        @JavascriptInterface
        public void pdfEnregistrer(String id, String html, String nom) {
            runOnUiThread(() -> {
                try {
                    com.mesheures.app.pdf.PdfSemaine.enregistrer(LegacyWebViewActivity.this, html, nom, (ok, texte) -> rendrePdf(id, ok, texte));
                } catch (Exception e) {
                    com.mesheures.app.diagnostic.Journal.e("MesHeuresPdf", "pdfEnregistrer", e);
                    rendrePdf(id, false, String.valueOf(e.getMessage()));
                }
            });
        }

        @JavascriptInterface
        public void programmationDemanderNotifications() {
            runOnUiThread(() -> {
                try {
                    com.mesheures.app.programmation.ProgrammationNative.demanderNotifications(LegacyWebViewActivity.this);
                } catch (Exception e) {
                    com.mesheures.app.diagnostic.Journal.e("MesHeuresProgrammation", "demanderNotifications", e);
                }
            });
        }
    }

    /** Chaîne JavaScript entre guillemets (échappement des guillemets, barres, fins de ligne et séparateurs Unicode). */
    static String texteJs(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (char c : String.valueOf(s).toCharArray()) {
            switch (c) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\u2028': b.append("\\u2028"); break;
                case '\u2029': b.append("\\u2029"); break;
                default: if (c < 0x20) b.append(String.format("\\u%04x", (int) c)); else b.append(c);
            }
        }
        return b.append('"').toString();
    }

    private void rendrePdf(String id, boolean ok, String texte) {
        if (web == null) return;
        String js = "(function(){try{window.MHRoadmap&&window.MHRoadmap.retour(" + texteJs(id) + "," + ok + ","
                + texteJs(texte) + ")}catch(e){}})()";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private WebView printWebView;
    private com.mesheures.app.muse.MusePont musePont;

    private void startPrintJob(String html) {
        try {
            WebView pw = new WebView(this);
            printWebView = pw; // référence forte : évite le GC pendant le job d'impression
            pw.getSettings().setJavaScriptEnabled(false);
            pw.setWebViewClient(new WebViewClient() {
                @Override
                public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    view.destroy();
                    if (printWebView == view) printWebView = null;
                    return true;
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    android.print.PrintManager printManager =
                            (android.print.PrintManager) getSystemService(PRINT_SERVICE);
                    if (printManager == null) {
                        Toast.makeText(
                                LegacyWebViewActivity.this,
                                "Impression indisponible sur cet appareil",
                                Toast.LENGTH_LONG
                        ).show();
                        return;
                    }
                    String jobName = "MesHeures-Document";
                    android.print.PrintDocumentAdapter adapter =
                            view.createPrintDocumentAdapter(jobName);
                    android.print.PrintAttributes attrs =
                            new android.print.PrintAttributes.Builder()
                                    .setMediaSize(
                                            android.print.PrintAttributes.MediaSize.ISO_A4
                                                    .asLandscape()
                                    )
                                    .setColorMode(
                                            android.print.PrintAttributes.COLOR_MODE_MONOCHROME
                                    )
                                    .build();
                    printManager.print(jobName, adapter, attrs);
                }
            });
            pw.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        } catch (Exception e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresPrint", "printHtml", e);
            Toast.makeText(
                    this,
                    "Impression impossible : " + e.getMessage(),
                    Toast.LENGTH_LONG
            ).show();
        }
    }

    /* V39.0.0 : applique le choix « Texte plus grand » enregistré (au démarrage et à chaque changement) */
    private void appliquerTexte() {
        try {
            int c = getSharedPreferences(com.mesheures.app.affichage.AffichagePlan.PREFS, MODE_PRIVATE).getInt(com.mesheures.app.affichage.AffichagePlan.CLE_TEXTE, 100);
            if (web != null) web.getSettings().setTextZoom(com.mesheures.app.affichage.AffichagePlan.zoom(zoomBase, c));
        } catch (Exception e) {
            com.mesheures.app.diagnostic.Journal.e("MesHeuresAffichage", "appliquerTexte", e);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // V36 FIX — le contenu Web ne doit pas passer sous la barre système.
        web = new WebView(this);
        core = new HybridCore(this);
        core.prepare(web);
        try { zoomBase = web.getSettings().getTextZoom(); } catch (Exception ignore) { }
        appliquerTexte();

        web.addJavascriptInterface(
                new MesHeuresAndroidBridge(),
                "MesHeuresAndroid"
        );
        /* V39.3.0 — Muse : export vers Drive, mises à jour proposées, accès direct par Tailscale (app-v393-muse.js). */
        musePont = new com.mesheures.app.muse.MusePont(this, web);
        web.addJavascriptInterface(musePont, "MesHeuresMuse");
        /* V40.4.0 : Coffre (agenda et documents en lecture seule, certificat vérifié, lectures hors du fil principal) */
        web.addJavascriptInterface(new com.mesheures.app.coffre.CoffrePont(this, web), "MesHeuresCoffre");
        try { com.mesheures.app.muse.MuseServeur.get(this).appliquer(); }
        catch (Exception e) { com.mesheures.app.diagnostic.Journal.e("MesHeuresMuse", "serveur", e); }


        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = core.intercept(request);
                return response != null ? response : super.shouldInterceptRequest(view, request);
            }

            /* V40.5.0 : moteur d'affichage tué (mémoire, plantage). Sans cette méthode, Android ferme l'application. */
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                com.mesheures.app.diagnostic.Journal.e("MesHeures", "moteur d'affichage arrêté, plantage=" + detail.didCrash(), null);
                reprendreApresArretDuMoteur(view);
                return true;
            }

            /* V37.4.1 — garde-fou : une nouvelle page n'a aucune fenêtre ouverte. */
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                dialogueRetour.pageChargee();
                if (retourDialogue != null) retourDialogue.setEnabled(false);
                sortie.navigation(false);
                sortie.annuler();
            }
        });

        /* MH JSON IMPORT FILECHOOSER V2 */
        web.setWebChromeClient(new WebChromeClient() {
            /* V37.4.1 — alert / confirm / prompt restants (module Planning) : fenêtre native aux couleurs de MesHeures.
             * Mêmes boutons (« OK », « Annuler »), même résultat qu'avant ; Retour ou appui hors de la fenêtre = Annuler. */
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                return dialogueNatif(message, result, null, false, null);
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                return dialogueNatif(message, result, null, true, null);
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                return dialogueNatif(message, result, result, true, defaultValue == null ? "" : defaultValue);
            }

            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {

                if (mhJsonFileCallback != null) {
                    mhJsonFileCallback.onReceiveValue(null);
                }
                mhJsonFileCallback = callback;
                planningPickStatus = "";

                /* V37.2 PLANNING : <input accept="image/*" capture> → appareil photo ; accept limité aux images → sélecteur
                 * de photos Android (sans permission de stockage). Tout autre champ garde le sélecteur de documents. */
                String[] acceptedTypes = params == null ? null : params.getAcceptTypes();
                boolean imagesOnly = acceptedTypes != null && acceptedTypes.length > 0;
                if (acceptedTypes != null) {
                    for (String type : acceptedTypes) {
                        String t = type == null ? "" : type.trim();
                        if (t.isEmpty() || !t.startsWith("image/")) { imagesOnly = false; break; }
                    }
                }
                if (imagesOnly && params.isCaptureEnabled()) {
                    launchPlanningCamera();
                    return true;
                }
                if (imagesOnly && Build.VERSION.SDK_INT >= 33) {
                    try {
                        Intent pick = new Intent(MediaStore.ACTION_PICK_IMAGES);
                        pick.setType("image/*");
                        startActivityForResult(pick, REQUEST_IMPORT_JSON);
                        return true;
                    } catch (Exception e) {
                        com.mesheures.app.diagnostic.Journal.w("MesHeuresPlanning", "photo picker indisponible, sélecteur de documents", e);
                    }
                }

                try {
                    Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);

                    // Ne retenir que de vrais types MIME (type/sous-type). Les
                    // accept="" HTML contiennent souvent des extensions (".json",
                    // ".pdf"...) qui ne sont PAS des types MIME valides : passées
                    // telles quelles à setType(), ACTION_OPEN_DOCUMENT ne trouve
                    // aucun fournisseur de documents et lève une exception.
                    String[] accepted = params == null ? null : params.getAcceptTypes();
                    java.util.ArrayList<String> validMimes = new java.util.ArrayList<>();

                    if (accepted != null) {
                        for (String type : accepted) {
                            if (type == null) continue;
                            String t = type.trim();
                            if (t.isEmpty() || "*/*".equals(t)) continue;
                            if (t.indexOf('/') > 0) validMimes.add(t);
                        }
                    }

                    // "*/*" garantit que le sélecteur système s'ouvre toujours ;
                    // les vrais types MIME trouvés servent juste de filtre
                    // indicatif pour l'UI du sélecteur, sans jamais bloquer l'appel.
                    intent.setType("*/*");
                    if (!validMimes.isEmpty()) {
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, validMimes.toArray(new String[0]));
                    }
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);
                    startActivityForResult(intent, REQUEST_IMPORT_JSON);
                    return true;

                } catch (Exception e) {
                    com.mesheures.app.diagnostic.Journal.e("MesHeuresImport", "open file chooser", e);
                    if (mhJsonFileCallback != null) {
                        mhJsonFileCallback.onReceiveValue(null);
                        mhJsonFileCallback = null;
                    }
                    Toast.makeText(LegacyWebViewActivity.this, "Impossible d'ouvrir le fichier JSON", Toast.LENGTH_LONG).show();
                    return false;
                }
            }
        });

        // Android 15/16 : gestion explicite des WindowInsets.
        // Le Web/PWA reste intégralement conservé.
        FrameLayout root = new FrameLayout(this);

        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
            );

            /* V37.6.0-F : clavier virtuel. En plein écran imposé (Android 15+), adjustResize ne redimensionne plus la page :
               le clavier recouvrait la fenêtre de saisie. La marge basse suit maintenant le clavier quand il est ouvert. */
            Insets clavier = insets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(
                    bars.left,
                    bars.top,
                    bars.right,
                    margeBasse(bars.bottom, clavier.bottom)
            );

            return WindowInsetsCompat.CONSUMED;
        });

        setContentView(root);
        ViewCompat.requestApplyInsets(root);

        /* V39.4.0 — Retour hors fenêtre : écran précédent, puis avis, puis fermeture au deuxième geste (toujours actif,
           enregistré avant celui des fenêtres, qui passe donc en premier quand une fenêtre est ouverte). */
        retourQuitter = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                gererRetourQuitter();
            }
        };
        getOnBackPressedDispatcher().addCallback(retourQuitter);

        /* V37.4.1 — Retour pendant une fenêtre MHDialogue : actif seulement quand le web en déclare une ouverte. */
        retourDialogue = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                gererRetourDialogue();
            }
        };
        getOnBackPressedDispatcher().addCallback(retourDialogue);

        web.loadUrl(HybridCore.ENTRY_URL);
    }

    /* ---------- V37.4.1 : bouton Retour pendant une fenêtre MHDialogue ---------- */
    private void gererRetourDialogue() {
        if (dialogueRetour.surRetour() == DialogueRetour.Decision.SYSTEME) { rendreRetour(); return; }
        final Runnable delai = () -> { if (dialogueRetour.delaiDepasse()) rendreRetour(); };
        web.postDelayed(delai, DialogueRetour.DELAI_MS);
        web.evaluateJavascript(
                "(function(){try{return !!(window.MHDialogue&&window.MHDialogue.retour())}catch(e){return false}})()",
                reponse -> {
                    web.removeCallbacks(delai);
                    if (dialogueRetour.reponseWeb(reponse)) rendreRetour();
                    else if (retourDialogue != null) retourDialogue.setEnabled(dialogueRetour.ouvert());
                });
    }

    /* ---------- V39.4.0 : Retour sans fenêtre ouverte ---------- */
    private void gererRetourQuitter() {
        if (sortie.peutRevenir()) {
            sortie.annuler();
            web.evaluateJavascript("(function(){try{return !!(window.MHGestes&&window.MHGestes.retour())}catch(e){return false}})()", null);
            return;
        }
        if (sortie.surRetour(android.os.SystemClock.uptimeMillis()) == SortieConfirmee.Decision.QUITTER) {
            finish();
            return;
        }
        web.evaluateJavascript("(function(){try{return !!(window.MHGestes&&window.MHGestes.avisQuitter())}catch(e){return false}})()",
                reponse -> {
                    if (!"true".equals(reponse) && !isFinishing())
                        Toast.makeText(LegacyWebViewActivity.this, "Glisse encore pour quitter MesHeures", Toast.LENGTH_SHORT).show();
                });
    }

    /* Retour rendu au système (comportement habituel de l'application). */
    private void rendreRetour() {
        if (retourDialogue != null) retourDialogue.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
    }

    /* ---------- V37.4.1 : fenêtres natives (alert / confirm / prompt) aux couleurs de MesHeures ---------- */
    private boolean dialogueNatif(String message, JsResult result, JsPromptResult saisie, boolean avecAnnuler, String valeur) {
        if (isFinishing()) return false;
        boolean sombreSysteme = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        final DialogueTheme th = DialogueTheme.depuis(dialogueThemeJson, sombreSysteme);
        final boolean danger = avecAnnuler && saisie == null && DialogueTheme.destructif(message);
        final AtomicBoolean fait = new AtomicBoolean(false);
        final float dp = getResources().getDisplayMetrics().density;
        AlertDialog.Builder b = new AlertDialog.Builder(this, th.sombre
                ? android.R.style.Theme_DeviceDefault_Dialog_Alert
                : android.R.style.Theme_DeviceDefault_Light_Dialog_Alert);
        b.setTitle("MesHeures");
        b.setMessage(message == null ? "" : message);
        final EditText champ = saisie != null ? new EditText(this) : null;
        if (champ != null) {
            champ.setText(valeur);
            champ.setSingleLine(true);
            champ.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
            champ.setSelectAllOnFocus(true);
            champ.setTextColor(th.texte);
            FrameLayout cadre = new FrameLayout(this);
            int m = Math.round(20 * dp);
            cadre.setPadding(m, Math.round(4 * dp), m, 0);
            cadre.addView(champ);
            b.setView(cadre);
        }
        b.setPositiveButton("OK", (d, w) -> {
            if (!fait.compareAndSet(false, true)) return;
            if (saisie != null) saisie.confirm(champ.getText().toString()); else result.confirm();
        });
        if (avecAnnuler) b.setNegativeButton("Annuler", (d, w) -> { if (fait.compareAndSet(false, true)) result.cancel(); });
        /* Retour ou appui hors de la fenêtre : alert = « OK » (simple information), confirm / prompt = « Annuler » */
        b.setOnCancelListener(d -> {
            if (!fait.compareAndSet(false, true)) return;
            if (avecAnnuler) result.cancel(); else result.confirm();
        });
        /* garde-fou : le résultat JavaScript est toujours rendu, une seule fois, même si la fenêtre disparaît autrement */
        b.setOnDismissListener(d -> { if (fait.compareAndSet(false, true)) result.cancel(); });
        final AlertDialog dlg = b.create();
        dlg.setCanceledOnTouchOutside(saisie == null);
        dlg.setOnShowListener(d -> {
            try {
                GradientDrawable fondArrondi = new GradientDrawable();
                fondArrondi.setColor(th.fond);
                fondArrondi.setCornerRadius(18 * dp);
                fondArrondi.setStroke(Math.max(1, Math.round(dp)), th.bord);
                if (dlg.getWindow() != null) dlg.getWindow().setBackgroundDrawable(fondArrondi);
                View msg = dlg.findViewById(android.R.id.message);
                if (msg instanceof TextView) ((TextView) msg).setTextColor(th.texte);
                Button ok = dlg.getButton(DialogInterface.BUTTON_POSITIVE);
                if (ok != null) ok.setTextColor(danger ? th.danger : th.action);
                Button non = dlg.getButton(DialogInterface.BUTTON_NEGATIVE);
                if (non != null) non.setTextColor(th.secondaire);
            } catch (RuntimeException e) {
                com.mesheures.app.diagnostic.Journal.w("MesHeuresDialogue", "thème de la fenêtre non appliqué", e);
            }
        });
        dlg.show();
        return true;
    }

    @Override
    protected void onActivityResult(
            int requestCode,
            int resultCode,
            Intent data
    ) {
        if (musePont != null && musePont.resultat(requestCode, resultCode, data)) return;
        if (requestCode == REQUEST_SAUVEGARDE_AUTO) {
            boolean ok = resultCode == RESULT_OK && data != null && data.getData() != null
                    && com.mesheures.app.sauvegarde.SauvegardeAuto.enregistrer(this, data.getData(), data.getFlags());
            if (web != null) web.evaluateJavascript("(function(){try{window.MHSauvegardeAuto&&window.MHSauvegardeAuto.choisi(" + ok + ")}catch(e){}})()", null);
            return;
        }
        if (requestCode == REQUEST_IMPORT_JSON) {
            if (mhJsonFileCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    Uri uri = data.getData();
                    if (uri != null) results = new Uri[]{uri};
                }
                if (results == null) planningPickStatus = "annule";
                mhJsonFileCallback.onReceiveValue(results);
                mhJsonFileCallback = null;
            }
            return;
        }
        if (requestCode == REQUEST_PLANNING_CAMERA) {
            File f = planningCaptureFile;
            boolean ok = resultCode == RESULT_OK && f != null && f.isFile() && f.length() > 0;
            if (!ok && f != null) f.delete();
            planningPickStatus = ok ? "ok" : "annule";
            deliverChooser(ok ? new Uri[]{planningCaptureUri} : null);
            planningCaptureFile = null;
            planningCaptureUri = null;
            return;
        }

        super.onActivityResult(
                requestCode,
                resultCode,
                data
        );

        if (requestCode != REQUEST_EXPORT_FILE) {
            return;
        }

        PendingExport finished = activeExport;
        activeExport = null;

        if (finished != null &&
                resultCode == RESULT_OK &&
                data != null &&
                data.getData() != null) {

            try {
                Uri uri = data.getData();

                OutputStream out =
                        getContentResolver()
                                .openOutputStream(uri);

                if (out == null) {
                    throw new java.io.IOException(
                            "OutputStream null"
                    );
                }

                out.write(finished.data);
                out.flush();
                out.close();

                Toast.makeText(
                        this,
                        "Fichier enregistré : "
                                + finished.name,
                        Toast.LENGTH_SHORT
                ).show();

            } catch (Exception e) {

                com.mesheures.app.diagnostic.Journal.e(
                        "MesHeuresExport",
                        "write file",
                        e
                );

                Toast.makeText(
                        this,
                        "Erreur d'enregistrement : "
                                + e.getMessage(),
                        Toast.LENGTH_LONG
                ).show();
            }
        }

        activeExport = null;
        launchNextExport();
    }

    /* V37.6.0-E : retour au premier plan (déverrouillage, retour depuis une autre application, notification « Service en cours »).
     * Les minuteries JavaScript du WebView ne tiennent pas compte de la veille du téléphone et la page ne reçoit pas toujours
     * « visibilitychange » : on demande explicitement le rapprochement des services programmés. Le calcul se fait toujours à partir
     * des heures programmées enregistrées (rien n'est compté pendant l'absence par un compteur). Sans effet tant que la page n'est
     * pas chargée (premier lancement : le module rapproche lui-même à son chargement). */
    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.evaluateJavascript(PROGRAMMATION_REPRISE + MUSE_REPRISE, null);   // V39.3.0 : un seul script par reprise
        }
        try { com.mesheures.app.muse.MuseServeur.get(this).appliquer(); } catch (Exception ignore) { }
    }

    /* V39.3.0 : au retour dans l'application, propositions de Muse en attente (accès direct) et export quotidien.
     * Point-virgule en tête : ajouté à PROGRAMMATION_REPRISE, deux fonctions immédiates sans « ; » s'appellent l'une l'autre
     * (TypeError, « Script error. » à chaque reprise en V39.3.0-A). */
    static final String MUSE_REPRISE = ";(function(){try{window.MHMuse&&window.MHMuse.reprise()}catch(e){}})()";

    /** Marge basse de la page : barre de navigation, ou clavier virtuel s'il est plus haut (V37.6.0-F). */
    static int margeBasse(int barres, int clavier) { return Math.max(barres, clavier); }

    static final String PROGRAMMATION_REPRISE =
            "(function(){try{if(window.MHProgrammation){window.MHProgrammation.rapprocher();window.MHProgrammation.planifier();}}catch(e){}})()";

    private static long dernierArretMoteur;
    private WebView webArretee;

    /** V40.5.0 : repart d'une vue neuve (les données sont dans le stockage de la WebView, déjà écrites) ; deux arrêts en
     *  moins de 30 s : on ferme au lieu de boucler. */
    private void reprendreApresArretDuMoteur(WebView morte) {
        if (morte.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) morte.getParent()).removeView(morte);
        morte.destroy();
        webArretee = morte;
        long ici = android.os.SystemClock.elapsedRealtime();
        boolean boucle = dernierArretMoteur != 0 && ici - dernierArretMoteur < 30_000L;
        dernierArretMoteur = ici;
        if (boucle) finish(); else recreate();
    }

    @Override
    protected void onDestroy() {
        if (web != null && web != webArretee) {
            web.destroy();
        }
        if (printWebView != null) {
            printWebView.destroy();
            printWebView = null;
        }
        super.onDestroy();
    }


}
