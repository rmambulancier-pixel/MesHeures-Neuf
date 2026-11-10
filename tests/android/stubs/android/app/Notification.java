package android.app;
/* Stub de test (V37.6.0) : conserve les champs posés par Notification.Builder. */
public class Notification{ public static final String CATEGORY_STATUS="status";
 public CharSequence titre,texte; public long quand; public boolean chrono,ongoing,autoCancel,montrerHeure,uneFois; public int icone; public String canal,categorie; public PendingIntent contenu; public final java.util.List<String> boutons=new java.util.ArrayList<>(); public final java.util.List<PendingIntent> boutonsIntents=new java.util.ArrayList<>();
 public static class Builder{ private final Notification n=new Notification();
  public Builder(android.content.Context c,String canal){n.canal=canal;}
  public Builder setSmallIcon(int i){n.icone=i;return this;} public Builder setContentTitle(CharSequence t){n.titre=t;return this;} public Builder setContentText(CharSequence t){n.texte=t;return this;}
  public Builder setWhen(long w){n.quand=w;return this;} public Builder setShowWhen(boolean b){n.montrerHeure=b;return this;} public Builder setUsesChronometer(boolean b){n.chrono=b;return this;}
  public Builder setOngoing(boolean b){n.ongoing=b;return this;} public Builder setAutoCancel(boolean b){n.autoCancel=b;return this;} public Builder setOnlyAlertOnce(boolean b){n.uneFois=b;return this;}
  public Builder addAction(int icone,CharSequence titre,PendingIntent p){n.boutons.add(String.valueOf(titre));n.boutonsIntents.add(p);return this;}
  public Builder setContentIntent(PendingIntent p){n.contenu=p;return this;} public Builder setCategory(String c){n.categorie=c;return this;} public Notification build(){return n;} } }
