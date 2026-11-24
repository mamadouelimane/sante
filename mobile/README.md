# Application Android

Enveloppe Capacitor de la plateforme : l'application ouvre `https://gravity-sante.vercel.app` (modifiable dans `capacitor.config.json` pour une installation souveraine, par exemple `https://sih.hopital.sn`), avec une page hors ligne locale. Les mises à jour de la plateforme arrivent sans republier l'application.

## Construire l'APK

Automatique : chaque modification du dossier `mobile/` déclenche le workflow « Application Android » sur GitHub, qui produit `gravity-sante-debug.apk` (onglet Actions → dernier passage → Artifacts).

Sur un poste avec Android Studio (JDK 17, SDK Android) :

```bash
cd mobile
npm install
npm run android:init
npm run android:apk     # android/app/build/outputs/apk/debug/app-debug.apk
```

Pour le Play Store : générer un AAB signé (`./gradlew bundleRelease`) avec la clé de l'éditeur, conservée hors du dépôt.
