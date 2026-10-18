package android.app;
public class PendingIntent{ public static final int FLAG_UPDATE_CURRENT=0x8000000,FLAG_IMMUTABLE=0x4000000;
 public final android.content.Intent intent; public final int code,flags,type; PendingIntent(int type,int code,android.content.Intent i,int f){this.type=type;this.code=code;intent=i;flags=f;}
 public static PendingIntent getBroadcast(android.content.Context c,int code,android.content.Intent i,int f){return new PendingIntent(1,code,i,f);}
 public static PendingIntent getActivity(android.content.Context c,int code,android.content.Intent i,int f){return new PendingIntent(2,code,i,f);} }
