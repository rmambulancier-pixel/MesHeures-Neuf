package android.app;
public class NotificationManager{ public static final int IMPORTANCE_DEFAULT=3; public static final int IMPORTANCE_HIGH=4;
 public final java.util.Map<Integer,Notification> affichees=new java.util.LinkedHashMap<>(); public final java.util.List<String> journal=new java.util.ArrayList<>(); public boolean autorise=true; public NotificationChannel canal; public final java.util.Map<String,NotificationChannel> canaux=new java.util.HashMap<>();
 public void createNotificationChannel(NotificationChannel c){canaux.put(c.id,c);if(!"mh_limites_journee".equals(c.id))canal=c;}
 public boolean areNotificationsEnabled(){return autorise;}
 public void notify(int id,Notification n){ if(!autorise)return; affichees.put(id,n); journal.add("notify:"+id+":"+n.titre); }
 public void cancel(int id){ affichees.remove(id); journal.add("cancel:"+id); } }
