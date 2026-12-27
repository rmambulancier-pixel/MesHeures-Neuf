package android.app;
/* Stub de test (V37.6.0) : mémorise les demandes d'autorisation. */
public class Activity extends android.content.Context{ public static String[] dernieresPermissions; public static int dernierCode=-1;
 public void recreate(){}
 public final void requestPermissions(String[] p,int code){dernieresPermissions=p;dernierCode=code;} }
