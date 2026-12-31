# Paisa Planner setup

Upload all these files (unzipped, not the zip) before you start.

## A. Put the app online (GitHub Pages, free)
1. Sign in at github.com. New repository, name `paisa`, Public.
2. "uploading an existing file" -> choose all files -> Commit changes.
3. Settings -> Pages -> Source: Deploy from a branch -> `main`, `/ (root)` -> Save.
4. After a minute or two open `https://YOUR-USERNAME.github.io/paisa/`

## B. Install
- iPhone / iPad: open the link in Safari -> Share -> Add to Home Screen.
- Android / laptop: open in Chrome -> menu -> Install app.
Open it once while online. After that it works offline.
On iPhone, enter data only in the Home Screen app: Safari keeps a separate copy.

## C. Sync (skip if you use one device)
1. console.firebase.google.com -> Create project (Analytics not needed). Stay on the Spark (free) plan.
2. Build -> Authentication -> Get started -> Email/Password -> Enable.
3. Authentication -> Users -> Add user (your email, a new strong password).
4. Authentication -> Settings -> User actions -> untick "Enable create (sign-up)".
5. Build -> Firestore Database -> Create database (region asia-south1, production mode).
6. Firestore -> Rules -> replace everything with the text in `firestore.rules` -> Publish.
7. Project settings -> Your apps -> Web (</>) -> register -> copy the `firebaseConfig` block.
8. In the app: Settings -> paste config -> Connect -> sign in. Repeat this step on each device.
   On a second device, sign in BEFORE entering anything.

## D. First use
1. Plan: set your real salary and amounts.
2. Plan -> pencil icon: enter balances you already have.
3. Home -> Salary received.
4. Settings: set your card bill due day, and a PIN if you want.
