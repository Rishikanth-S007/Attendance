## Deployment model

Attendance Pro is built to run on your own network with Docker Compose: the Express API, the dlib face service and MongoDB run on one local machine, and kiosks or phones reach it over the LAN. Nothing needs the internet after the images are built.

**Live demo (sample data only):** https://attendance-eight-alpha.vercel.app/ — the admin dashboard running on built-in sample data. There is no server behind it, no sign-in, and nothing you change is saved. It shows the interface, not a running system; the real system is the Docker Compose setup below, which runs on your own hardware.

### Running it
1. `cp .env.example .env`, set `JWT_SECRET` (`openssl rand -hex 48`) and `SETUP_TOKEN`.
2. To use it from another computer or a phone, set `PUBLIC_API_URL=http://<server-ip>:5000/api` and `DASHBOARD_ORIGIN=http://<server-ip>:8080`, then `docker compose up --build`. `PUBLIC_API_URL` is baked into the dashboard at build time, so rebuild after changing it.
3. Create the first admin once (see Setup above) and delete `SETUP_TOKEN` afterwards.
4. Forgotten admin password: `docker compose exec backend node src/scripts/reset-admin-password.js <email>`.

### Known limitations
- **No liveness detection.** A photo of an enrolled person on a screen can be accepted. Use it where someone supervises the kiosk, or add a liveness check.
- **Overnight shifts are not supported.** A shift must start and end on the same calendar day.
- **GPS rules and kiosks.** Once any Office exists, check-in needs a GPS fix inside its radius (accuracy 100 m or better). Wall-mounted devices without GPS should set `GEOFENCE_ENFORCE=false`.
- **Server clock.** All timestamps come from the server. Keep its clock accurate (NTP, or a hardware clock when offline).
- **Backups.** Data lives in the `mongo-data` Docker volume. Back it up, for example with `docker compose exec -T mongo mongodump --archive > backup.archive`.
- **Scale.** Each scan sends every enrolled face template to the face service, which is fine for tens to a few hundred people and slows down beyond that.
- **Transport.** Traffic on the LAN is plain HTTP, including the device key. Use a trusted network or put a TLS proxy in front.
- **Minor.** The department filter overrides an employee filter in the attendance list, and two simultaneous leave requests can briefly overspend a balance.
