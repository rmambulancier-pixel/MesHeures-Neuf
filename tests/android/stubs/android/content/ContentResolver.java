package android.content; public class ContentResolver{ public java.io.OutputStream openOutputStream(android.net.Uri u) throws java.io.FileNotFoundException {return null;}
 /* V38.0.0 : sauvegarde automatique */
 public java.io.OutputStream openOutputStream(android.net.Uri u,String mode) throws java.io.FileNotFoundException {return null;}
 /* V40.1 : relecture de la sauvegarde */ public java.io.InputStream openInputStream(android.net.Uri u) throws java.io.FileNotFoundException {return null;}
 public void takePersistableUriPermission(android.net.Uri u,int f){} public void releasePersistableUriPermission(android.net.Uri u,int f){}
 public android.database.Cursor query(android.net.Uri u,String[] p,String s,String[] a,String o){return null;} }
