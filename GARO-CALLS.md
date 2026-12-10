# Garo Calls: voice and video calls, and Call Garo

## What was added
- **Private chats:** phone and camera buttons at the top of every private chat (hidden if you blocked the person).
- **Groups:** phone and camera buttons at the top of every group. Everyone in the group is rung; people join when they accept. Anyone who was not available sees a green **"Call in progress, Join"** bar inside the chat while the call is running.
- **Call screen** (like your screenshot): big avatar and name, timer, **Speaker, Start Video, Mute, End Call**, a minimise arrow (the call keeps going; tap the green pill at the top to come back), a flip-camera button when the device has two cameras, and a tile grid with a green outline on whoever is talking when there are several people or video.
- **Everyone uses their own default microphone, camera and speaker.** Echo cancellation, noise suppression and auto gain are on. On computers, **Speaker** lets you pick another output device (where the browser allows it); phones choose earpiece or loudspeaker themselves.
- **Call Garo:** the phone button at the top of **New Chat**. Garo greets you ("Hi Ada, I'm Garo. What's on your mind today?"), you talk, Garo answers by voice, and it listens again, like a phone call. Tap **Tap to interrupt** to cut in, **Mute** to pause, **Voice** to pick a different voice. Live captions are shown.

## How it works (short)
Audio and video travel directly between devices (WebRTC); the server only passes the set-up messages, which are deleted after minutes. A call that nobody answers stops ringing after about 45 to 70 seconds. If someone closes the app mid-call they are removed after about 75 seconds. In groups everyone connects to everyone, so the limits are **8 people for voice and 6 for video**. Bigger group calls need a media server (SFU) such as LiveKit, which is a separate project.

## What you must do once
1. Run `GARO-SETUP-ALL.sql` (or just `15-calls.sql`) in Supabase.
2. Upload `index.html`, `terms.html`, `privacy.html`.
3. **Set up TURN (strongly recommended).** Phones on mobile data are often behind carrier NAT, and a direct connection is impossible there. Without TURN some calls will ring and then fail to connect. Calls on the same Wi-Fi or on home broadband usually work without it.

### coturn on your Oracle machine
```bash
sudo apt update && sudo apt install -y coturn
# a long random secret
openssl rand -hex 32
```
Edit `/etc/turnserver.conf`:
```
listening-port=3478
tls-listening-port=5349
fingerprint
use-auth-secret
static-auth-secret=PASTE_THE_SECRET
realm=garoai.duckdns.org
total-quota=100
no-multicast-peers
min-port=49152
max-port=65535
# for TLS (turns:), after you have a certificate for the host name:
# cert=/etc/letsencrypt/live/garoai.duckdns.org/fullchain.pem
# pkey=/etc/letsencrypt/live/garoai.duckdns.org/privkey.pem
```
Set `TURNSERVER_ENABLED=1` in `/etc/default/coturn`, then `sudo systemctl enable --now coturn`.

Open the ports in **both** places on Oracle: the cloud *Security List / NSG* (ingress) and the machine firewall:
```bash
sudo iptables -I INPUT -p udp --dport 3478 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 3478 -j ACCEPT
sudo iptables -I INPUT -p tcp --dport 5349 -j ACCEPT
sudo iptables -I INPUT -p udp --dport 49152:65535 -j ACCEPT
sudo netfilter-persistent save
```
Tell Garo about it (Supabase SQL Editor, signed in as the site administrator):
```sql
select site_admin_set_call_config('turn_urls','turn:garoai.duckdns.org:3478?transport=udp,turn:garoai.duckdns.org:3478?transport=tcp,turns:garoai.duckdns.org:5349?transport=tcp');
select site_admin_set_call_config('turn_secret','PASTE_THE_SAME_SECRET');
select site_admin_call_status();   -- shows whether TURN is configured
```
The app asks the database for short-lived TURN passwords (valid about 6 hours) so the secret never reaches the browser.

## Testing
1. Open Garo on two devices, signed in as two different people who share a chat. Press the phone button on one.
2. The other device should ring within about 5 seconds (it rings while Garo is open in a tab or the installed app). Accept, talk, try Mute, Start Video, minimise and End Call.
3. Test once with one phone on mobile data. If it says "Could not connect", set up TURN.
4. Group: three people, start from the group, everyone accepts, one leaves, the others stay.

## Troubleshooting
- **No ring:** the other person must have Garo open and be signed in. Browsers cannot ring a closed app (that needs a native app or web push, not built).
- **"Needs permission":** allow camera and microphone for the site in the browser settings. Calls need https (GitHub Pages is https).
- **Ringing, then "Could not connect":** TURN is missing or its ports are blocked.
- **No sound on one side:** check the output device (Speaker button) and the phone's volume.
- **Call Garo does nothing:** your browser has no speech recognition (Firefox), or the microphone is blocked. In Chrome it also needs internet access to Google's speech service.

## Honest limits
Calls ring only while Garo is open. Group calls are small-group (mesh). Calls are not recorded or saved. Echo is controlled by the browser; headphones give the best result on group calls. Call Garo takes turns (Garo does not hear you while it speaks) to avoid echo.
