# TeamFlow API

REST API for TeamFlow, a project management app with workspaces, Kanban boards, sprints and role-based access control. The React frontend lives in [teamflow-client](https://github.com/pandidurait28/teamflow-client).

![TeamFlow sprint board](https://raw.githubusercontent.com/pandidurait28/teamflow-client/main/docs/screenshots/board.png)

## Highlights

- **Authentication:** email and password with email verification and password reset. Access tokens are short-lived JWTs. Refresh tokens are random, stored hashed, rotated on every use and kept in an httpOnly cookie. Reusing an old token signs that user out on every device.
- **Dynamic RBAC:** every workspace starts with Admin, Manager and Member roles and can create its own from a permission catalog (`task:delete_any`, `sprint:manage`, ...). The catalog is synced to the database on startup, and a `requirePermission` middleware guards the routes.
- **Workspaces and invites:** slugs, email invites with expiring tokens, an invite inbox. The workspace owner always keeps full access and can't be removed or demoted.
- **Projects, boards and tickets:** ticket keys (`CP-12`) issued under a row lock so numbers are never duplicated. Epics, stories, tasks and bugs, column ordering, and a change history for every field.
- **Sprints and backlog:** planning, starting and completing sprints, with committed and completed story points recorded for each sprint.
- **Collaboration:** threaded comments with mentions, checklists, attachments uploaded straight from the browser to Cloudinary with a signed request, and notifications.
- **Overview:** a dashboard summary, My tasks, and search across every project the caller can open.
- Request validation with Zod, and one consistent error format: `{ error: { code, message, fields? } }`.

## Tech stack

Node.js, Express 5, TypeScript, PostgreSQL, Prisma 7, Zod, JSON Web Tokens, bcrypt, Nodemailer, Cloudinary (optional), Helmet.

## Getting started

You need Node.js 20.19 or newer and a PostgreSQL database: local, Docker, or a free [Neon](https://neon.tech) instance.

```bash
git clone https://github.com/pandidurait28/teamflow-api.git
cd teamflow-api
npm install          # also generates the Prisma client
cp .env.example .env # then fill in DATABASE_URL, JWT_ACCESS_SECRET and SMTP
npm run db:migrate   # create the tables
npm run dev
```

The API runs at http://localhost:4000. `GET /health` returns `{ "status": "ok" }`.

For email in development, a free [Mailtrap](https://mailtrap.io) sandbox inbox catches the verification, reset and invite emails.

To run PostgreSQL with Docker:

```bash
docker run --name teamflow-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=teamflow -p 5432:5432 -d postgres:16
# DATABASE_URL="postgresql://postgres:postgres@localhost:5432/teamflow?schema=public"
```

### Environment variables

All variables are listed in [`.env.example`](.env.example) and validated at startup in [`src/config/env.ts`](src/config/env.ts).

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | yes | At least 16 characters, e.g. `openssl rand -hex 32` |
| `SMTP_USER`, `SMTP_PASS` | yes | SMTP credentials. `SMTP_HOST` and `SMTP_PORT` default to Mailtrap |
| `CORS_ORIGIN` | prod | Frontend origin allowed to call the API |
| `FRONTEND_URL` | prod | Used for links in emails |
| `COOKIE_SECURE`, `COOKIE_SAME_SITE` | prod | `true` and `none` when the frontend is on another domain |
| `CLOUDINARY_*` | no | Enables file uploads. Without them, attachments are links only |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start with reload on change |
| `npm run build` | Compile to `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:migrate` | Create and apply a migration in development |
| `npm run db:deploy` | Apply pending migrations in production |
| `npm run db:studio` | Browse the data in Prisma Studio |

## API overview

Every route is under `/api`. Everything except sign-up, sign-in and invite previews needs `Authorization: Bearer <accessToken>`.

| Resource | Base path |
| --- | --- |
| Auth | `/auth` (register, verify-email, login, refresh, logout, forgot/reset password, profile) |
| Workspaces, members, invites | `/workspaces`, `/workspaces/:workspaceId/members`, `/workspaces/:workspaceId/invites` |
| Roles | `/workspaces/:workspaceId/roles` |
| Projects, labels, columns | `/workspaces/:workspaceId/projects` |
| Tasks | `/workspaces/:workspaceId/projects/:projectId/tasks` |
| Sprints | `/workspaces/:workspaceId/projects/:projectId/sprints` |
| Comments, checklists, attachments | `.../tasks/:taskId/comments`, `/checklists`, `/attachments` |
| Overview | `/workspaces/:workspaceId/overview` (dashboard, my tasks, search) |
| Notifications | `/notifications` |

## Project structure

```
prisma/
  schema.prisma      Data model
  migrations/        SQL migrations
src/
  config/            Environment validation
  lib/               Prisma client, JWT, cookies, mail and its templates, Cloudinary
  middleware/        authenticate, requirePermission, validate, error handling
  modules/<domain>/  routes -> controller -> service, plus a Zod schema
  modules/rbac/      Permission registry, role templates, catalog sync
  server.ts          Connects to the database, then starts listening
```

## Deployment

The example below uses [Render](https://render.com) for the API and [Neon](https://neon.tech) for PostgreSQL. Both have free tiers.

1. Create a Neon database and copy its connection string.
2. On Render, create a **Blueprint** from this repository. [`render.yaml`](render.yaml) sets up the web service. Or create a Web Service by hand with:
   - Build command: `npm ci --include=dev && npm run build && npm run db:deploy`
   - Start command: `npm start`
   - Health check path: `/health`
3. Fill in the environment variables: `DATABASE_URL`, the SMTP values, and `CORS_ORIGIN` and `FRONTEND_URL` set to the frontend URL. Use `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` so the refresh cookie works across domains.
4. Point the frontend's `VITE_API_BASE_URL` at `https://<your-service>.onrender.com/api`.

Free Render services sleep after a period of inactivity, so the first request can take a while.

Some browsers, Safari in particular, block cookies set by a different site. For the most reliable sign-in, put both apps under one domain you own, for example `app.example.com` and `api.example.com`.

## License

[MIT](LICENSE)
