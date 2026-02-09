# 🚀 COMPLETE FIREBASE SETUP GUIDE

Your application code is fully configured! However, for Security and Functionality, you **MUST** perform these 3 steps in your Firebase Console for the project **`toproof-59f37`**.

If you do not do these steps, you will see "Permission Denied" errors when trying to Login or Upload.

---

## **STEP 1: Enable Authentication** 🔐

1.  Go to the **[Firebase Console](https://console.firebase.google.com/project/toproof-59f37/authentication)**.
2.  Click on **Authentication** in the left sidebar.
3.  Click the **Get Started** button.
4.  Select the **Sign-in method** tab.
5.  Click on **Email/Password**.
6.  Toggle **Enable** to ON. (Leave "Email link (passwordless sign-in)" OFF).
7.  Click **Save**.

---

## **STEP 2: Enable Realtime Database** 🗄️

1.  Go to the **[Firebase Console](https://console.firebase.google.com/project/toproof-59f37/database)**.
2.  Click on **Realtime Database** in the left sidebar.
3.  Click **Create Database**.
4.  Choose your location (defaults are usually fine) -> Click **Next**.
5.  Select **Start in test mode** (quickest way to start) OR **Locked mode**.
    *   *If you choose Locked mode, you MUST paste the rules below immediately.*
6.  Click **Enable**.
7.  Go to the **Rules** tab at the top.
8.  **DELETE EVERYTHING** there and **PASTE** this exact code:

```json
{
  "rules": {
    ".read": "auth != null",
    ".write": "auth != null"
  }
}
```

9.  Click **Publish**.

---

## **STEP 3: Enable Storage** ☁️

1.  Go to the **[Firebase Console](https://console.firebase.google.com/project/toproof-59f37/storage)**.
2.  Click on **Storage** in the left sidebar.
3.  Click **Get Started**.
4.  Select **Start in test mode** -> Click **Next**.
5.  Choose your cloud bucket location -> Click **Done**.
6.  Go to the **Rules** tab at the top.
7.  **DELETE EVERYTHING** there and **PASTE** this exact code:

```
rules_version = '2';

service firebase.storage {
  match /b/{bucket}/o {
    match /{allPaths=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

8.  Click **Publish**.

---

### 🎉 **YOU ARE DONE!**

Now confirm that your application is running perfectly:
1.  Try to **Register** a new user.
2.  Try to **Login** with that user.
3.  Try to **Upload** an image or file.

Everything should work seamlessly!
