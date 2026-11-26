package android.content.pm;
public class PackageManager{ public static final String FEATURE_CAMERA_ANY="android.hardware.camera.any"; public static boolean camera=true; public static final PackageManager STUB=new PackageManager();
 public boolean hasSystemFeature(String f){return FEATURE_CAMERA_ANY.equals(f)&&camera;}
 public PackageInfo getPackageInfo(String n,int f) throws NameNotFoundException {PackageInfo p=new PackageInfo();p.packageName=n;p.versionName="38.0.0";return p;}
 public static class NameNotFoundException extends Exception{} }
