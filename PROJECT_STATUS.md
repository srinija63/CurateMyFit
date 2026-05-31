# CurateMyFit - Project Status

## Current state

- Mobile app and backend are both running and integrated.
- Network routing issues between Expo Go and backend are resolved.
- Upload flow works again and saves wardrobe items.
- Mannequin preview renders selected garments using transparent cutouts (`overlay_image_path`) only.
- Per-mannequin overlay placement maps are implemented for:
  - women-regular
  - women-plus
  - men-regular
  - men-plus

## Cutout status behavior

- New uploads:
  - upload returns fast
  - cutout generation runs in background
- If an item has no cutout yet, mannequin preview shows a warning.
- Backend endpoint added to regenerate cutout for existing items:
  - `POST /wardrobe-items/{item_id}/regenerate-cutout`
- Outfits screen includes a button to generate missing cutouts for the active fit.

## Important files changed

- `backend/app/main.py`
  - async/background cutout generation
  - regenerate-cutout endpoint
  - CORS adjustments
- `mobile/lib/utils/getApiBaseUrl.ts`
  - robust API base URL resolution for web/native
- `mobile/lib/api/client.ts`
  - improved network error messages
- `mobile/lib/api/uploads.ts`
  - proper FormData file upload handling on web
- `mobile/lib/api/wardrobe.ts`
  - regenerate cutout API call
- `mobile/app/outfits/index.tsx`
  - mannequin-only overlay rendering
  - overlay missing warning
  - frame/fit-specific garment placement
  - generate missing cutouts action

## How to run

### Backend

```powershell
cd C:\Users\Lenovo\Desktop\CurateMyFit\backend
.\.venv\Scripts\python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Mobile

```powershell
cd C:\Users\Lenovo\Desktop\CurateMyFit\mobile
npm start
```

## If cutout not visible on mannequin

1. Pull-to-refresh wardrobe.
2. Reopen Outfits and select fit again.
3. Tap `Generate missing cutouts`.
4. Wait a few seconds and refresh.

## Next recommended tasks

1. Add persistent `cutout_status` field (`pending/ready/failed`) to improve UX and diagnostics.
2. Auto-trigger regenerate for missing cutouts when a fit is selected (optional).
3. Add retry/backoff and logging for failed cutout generations.
4. Add lightweight admin/debug endpoint to list recent cutout failures.

