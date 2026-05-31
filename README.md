# CurateMyFit

Upload your wardrobe, curate the best outfit combinations from what you choose, and preview looks on a mannequin — with a 3D try-on scaffold and photo-based virtual try-on planned via [Replicate](https://replicate.com).

**Repository:** [github.com/srinija63/CurateMyFit](https://github.com/srinija63/CurateMyFit)

---

## Features

- **Wardrobe upload** — Add tops, bottoms, dresses, shoes, outerwear, and accessories with category metadata.
- **Automatic cutouts** — Background removal (DeepLab + rembg) produces transparent garment overlays for preview.
- **CLIP outfit curation** — Ranks combinations by visual cohesion; supports single-category flows (e.g. tops only).
- **Customize** — Toggle which categories matter and how many outfits to generate; missing shoes/accessories never block results.
- **2D mannequin preview** — Layered cutouts on women/men, regular/plus silhouettes.
- **3D try-on (beta)** — Rotatable mannequin with garment textures (scaffold; photo VTON is the target for realistic “wearing” looks).

---

## Stack

| Layer | Tech |
|--------|------|
| Mobile | Expo, React Native, TypeScript, React Three Fiber |
| Backend | FastAPI, SQLModel, PostgreSQL (+ pgvector image) |
| ML | CLIP-style embeddings, rembg, DeepLab cutouts |
| Optional AI stylist | OpenAI-compatible API (Gemini via `LLM_BASE_URL`) |

---

## Project structure

```
CurateMyFit/
├── backend/          # FastAPI API, cutouts, embeddings, outfit engine
├── mobile/           # Expo app (wardrobe, outfits, try-on)
├── docker-compose.yml
├── web/              # Static landing (optional)
└── finance-dashboard/  # Separate demo app (optional)
```

---

## Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.11+
- **Docker Desktop** (for local Postgres)
- **Expo Go** on your phone (for device testing)

---

## Quick start

### 1. Database

```powershell
docker compose up -d
```

Postgres runs on `localhost:5432` (user/password/db: `curatemyfit`).

### 2. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Edit .env — set DATABASE_URL and optional API keys
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Health check: [http://localhost:8000/health](http://localhost:8000/health)

> First cutout/embedding run may download ML models and take a minute.

### 3. Mobile

```powershell
cd mobile
npm install
```

Create `mobile/.env` (not committed to git):

```env
EXPO_PUBLIC_API_BASE_URL=http://YOUR_LAN_IP:8000
```

Replace `YOUR_LAN_IP` with your PC’s Wi‑Fi address (e.g. `192.168.0.106`). Phone and PC must be on the same network.

```powershell
npm start
```

Scan the QR code with Expo Go.

---

## Environment variables

### Backend (`backend/.env`)

Copy from `backend/.env.example`:

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | API port (default `8000`) |
| `OPENAI_API_KEY` | Optional — for `suggest_engine=openai` |
| `LLM_BASE_URL` | Optional — OpenAI-compatible base URL (e.g. Gemini) |
| `OPENAI_OUTFIT_MODEL` | Model name for AI stylist mode |
| `GARMENT_CUTOUT_ENGINE` | `hybrid` (default), `deeplabv3`, or `rembg` |
| `REPLICATE_API_TOKEN` | Optional — for future photo virtual try-on |

**Never commit `backend/.env` or `mobile/.env`.**

### Mobile (`mobile/.env`)

| Variable | Description |
|----------|-------------|
| `EXPO_PUBLIC_API_BASE_URL` | Backend URL reachable from your phone |

---

## Physical device networking

If the phone cannot reach the API:

1. Run backend with `--host 0.0.0.0`.
2. Set `EXPO_PUBLIC_API_BASE_URL` to your PC’s LAN IP (not `localhost`).
3. Allow **TCP port 8000** through Windows Firewall (inbound rule).
4. Restart Expo: `npm run start -- --clear`.

The mobile client retries several candidate base URLs automatically.

---

## Main API endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/health` | Service health |
| `GET` | `/wardrobe-items` | List wardrobe |
| `POST` | `/wardrobe-items` | Upload item (multipart) |
| `POST` | `/wardrobe-items/{id}/regenerate-cutout` | Regenerate transparent overlay |
| `POST` | `/wardrobe-items/{id}/recompute-embedding` | Recompute CLIP embedding |
| `POST` | `/outfits/suggest` | Rank outfit combinations |

Interactive docs: [http://localhost:8000/docs](http://localhost:8000/docs)

---

## App flow

1. **Add items** — Upload clear single-garment photos on plain backgrounds.
2. **Wait for cutouts** — New uploads process cutouts in the background; refresh wardrobe if overlay is missing.
3. **Outfits** — Select pieces, open **Customize** for category toggles, tap **Curate my fit**.
4. **Preview** — 2D mannequin with layered cutouts.
5. **3D try-on** — Beta rotatable view from Preview or the header button.

---

## Troubleshooting

**Cutout missing on mannequin**

- Pull to refresh wardrobe.
- Tap **Generate missing cutouts** on the Outfits screen.
- Call `POST /wardrobe-items/{id}/regenerate-cutout` for a single item.

**Outfit generation returns empty**

- Select at least one item in an enabled category.
- Ensure embeddings are ready (`embedding_status=ready`) or rely on heuristic fallback for partial data.

**Upload fails from phone**

- Check `EXPO_PUBLIC_API_BASE_URL` and firewall.
- Confirm backend logs show incoming requests.

---

## Roadmap

- [ ] Photo virtual try-on via Replicate (`POST /tryon/render` + “Try on my photo”)
- [ ] Persistent cutout status UX improvements
- [ ] Full-outfit VTON (top + bottom in one pass)

See [PROJECT_STATUS.md](./PROJECT_STATUS.md) for implementation notes.

---

## License

Private project — add a license file if you open-source this repo.
