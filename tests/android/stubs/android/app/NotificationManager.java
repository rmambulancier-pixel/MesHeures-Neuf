package android.app;
public class NotificationManager{ public static final int IMPORTANCE_DEFAULT=3;
 public final java.util.Map<Integer,Notification> affichees=new java.util.LinkedHashMap<>(); public final java.util.List<String> journal=new java.util.ArrayList<>(); public boolean autorise=true; public NotificationChannel canal;
 public void createNotificationChannel(NotificationChannel c){canal=c;}
 public boolean areNotificationsEnabled(){return autorise;}
 public void notify(int id,Notification n){ if(!autorise)return; affichees.put(id,n); journal.add("notify:"+id+":"+n.titre); }
 public void cancel(int id){ affichees.remove(id); journal.add("cancel:"+id); } }
