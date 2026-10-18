package android.app;
/* Stub de test (V37.6.0) : enregistre l'alarme réglée ; signatures identiques à l'API réelle. */
public class AlarmManager{ public static final int RTC_WAKEUP=0;
 public long quand=0; public String mode="aucune"; public PendingIntent operation; public boolean exactAutorise=true; public boolean refuserExact=false; public int appels=0;
 public void setExactAndAllowWhileIdle(int type,long t,PendingIntent op){appels++; if(refuserExact)throw new SecurityException("exact refusé"); quand=t;mode="exacte";operation=op;}
 public void setAndAllowWhileIdle(int type,long t,PendingIntent op){appels++;quand=t;mode="inexacte";operation=op;}
 public void cancel(PendingIntent op){quand=0;mode="aucune";operation=null;}
 public boolean canScheduleExactAlarms(){return exactAutorise;} }
