# Focus80

Focus80 is a personal, AI-assisted mobile and web application that helps people make sustained progress on important projects without cognitive overload or guilt. It acts as a benevolent co-pilot that turns goals into progressive roadmaps, presents only the next relevant action, and adapts recommendations to the user's physical energy and mental state.

The V1 experience includes guided project creation, adaptive energy check-ins, one-at-a-time action generation, an 80% done definition of success, focus sessions, idea capture, project progress tracking, and a manageable AI memory. The app is intended for people who experience ADHD traits or difficulties with concentration, prioritization, action initiation, perfectionism, and cognitive overload.

The project uses TypeScript, React Native, and Expo, with Supabase for PostgreSQL, authentication, and server-side AI functions.

The current app is an Expo and TypeScript starter with a minimal initial screen; the Focus80 features described above are not implemented yet.

## Development

### Supabase setup

1. Copy the environment example and enter only client-public Supabase values:

   ```bash
   cp .env.example .env.local
   ```

2. In `.env.local`, set:

   - `EXPO_PUBLIC_SUPABASE_URL` to the project URL shown in Supabase.
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the project's public `anon` or
     `publishable` key.

   Never use a `service_role`, secret, database password, or administrator
   token in an `EXPO_PUBLIC_*` variable or in Git. Local `.env` files are
   ignored by Git.

3. Start the app:

   - Web: `npm run web`
   - Mobile: `npm start`, then scan the QR code with Expo Go or press `a` for
     Android or `i` for iOS when available.
   - Android directly: `npm run android`
   - iOS directly: `npm run ios`

Expo will fail at startup when either public variable is absent or empty and
will identify only the variable names; it does not print or log key values.

### Commands

- `npm install` installs dependencies.
- `npm test` runs the test suite.
