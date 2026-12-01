# AdMob ID — единый список для замены тестовых на рабочие

В приложении стоят **тестовые ID Google** (`ca-app-pub-3940256099942544...`).
С ними покупки и реклама работают в тестовом режиме, но **денег не приносят**
и Google может отклонить релиз. Заменить перед публикацией!

## Где взять рабочие ID

1. Аккаунт: https://admob.google.com → «Приложения» → «Добавить приложение».
2. App ID приходит сразу при создании приложения (формат `ca-app-pub-XXXXXXXX~YYYYYYYYYY`).
3. Unit ID — по три блока: «Баннер», «Межстраничная», «Rewarded» —
   создать в разделе «Блоки рекламы» (формат `ca-app-pub-XXXXXXXX/YYYYYYYYYY`).
4. **Важно:** первые тестовые ID, которые AdMob выдаст новичку, тоже помечены
   как тестовые — пока приложение не заработает реальный трафик, реклама может
   не показываться. Это нормально.

## Куда вставить (Android, файл `android/app/`)

| ID | Файл | Константа / строка |
|---|---|---|
| App ID | `app/src/main/AndroidManifest.xml` | `android:value="ca-app-pub-..."` в блоке `<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID">` (сейчас строка 23) |
| Баннер | `app/src/main/java/com/tommlee/daysbygone/AdsManager.java` | `UNIT_BANNER` (строка 39) |
| Межстраничная | `app/src/main/java/com/tommlee/daysbygone/AdsManager.java` | `UNIT_INTERSTITIAL` (строка 40) |
| Rewarded | `app/src/main/java/com/tommlee/daysbygone/AdsManager.java` | `UNIT_REWARDED` (строка 41) |

## iOS (когда появится Mac, файлы `store/apple/`)

| ID | Файл | Константа |
|---|---|---|
| App ID | `Info.plist` | `GADApplicationIdentifier` |
| Баннер/межстраничная/rewarded | `AdsManagerIOS.swift` | три константы unit id вверху файла |

## После замены

```bash
cd android
./gradlew clean bundleRelease assembleRelease   # пересобрать
```

- versionCode поднять на +1 при каждой публикации (сейчас 31 / 4.7).
- Проверить тестовую рекламу на телефоне: `adb install -r dist/days-bygone-osada-v4.7.apk`
- Полезно добавить `app-ads.txt` на домен (в Google Play Console → Настройки приложения).

## Текущие тестовые ID (не менять до получения рабочих!)

| Что | ID |
|---|---|
| App ID | `ca-app-pub-3940256099942544~3347511713` |
| Баннер | `ca-app-pub-3940256099942544/6300978111` |
| Межстраничная | `ca-app-pub-3940256099942544/1033173712` |
| Rewarded | `ca-app-pub-3940256099942544/5224354917` |

> Актуальная версия приложения на момент обновления: 4.7 (versionCode 31).