# AI answering service for missed calls

When a business owner doesn't pick up their cell, the call goes to an AI assistant
that knows the business. It answers questions, takes messages, and books visits,
then texts the owner right away. The owner sees everything in a phone app.

First business: **M&A Advanced Repair & Service** (Brunswick, Ohio). The same server
and app run any number of businesses: each one is a profile, not a separate app.

## How a call flows

```
Customer calls the owner's cell (Verizon, T-Mobile, AT&T...)
      │  owner doesn't answer
      ▼
Carrier "forward when unanswered" ──► the business's AI number (Twilio)
      │
      ▼
Twilio ConversationRelay (speech-to-text and text-to-speech)
      │  text over a websocket
      ▼
This server ──► Claude, with the business profile and tools:
                 check_availability · book_appointment · take_message · end_call
      │
      ├─► saves messages, bookings and transcripts
      └─► texts the owner (URGENT for emergencies)
```

The owner keeps their own number. Nothing is installed on the phone for calls to
work: forwarding is a carrier feature turned on with a dial code
(Verizon `*71` + number, T-Mobile `**61*1` + number + `#`) or in Android's
Phone settings. The app's Setup tab has tap-to-dial buttons for each carrier.

## The owner app

An installable web app (Chrome on Android: menu > "Install app"). It has these tabs:

- **Messages**: who called, their number (tap to call back), what they need, urgent first, with the call transcript.
- **Bookings**: visits the assistant booked as requests. Confirm, mark done, cancel or restore.
- **Customers**: who each phone number belongs to (name, business, address). Import Magdy's phone contacts with one tap (Chrome on Android) or a Google Contacts export (.vcf/.csv). Known callers are greeted by name and never asked for what's saved; the assistant adds new callers by itself (`save_caller` tool, plus every booking and message).
- **Business**: everything the assistant knows and says: greeting, services, hours, emergency policy,
  booking rules, answers to common questions, and rules. Changes apply on the next call.
- **Practice**: talk to the assistant from the app as if you were a caller, by voice or typing. **Mute** turns your microphone off, **Stop** cuts the assistant off mid-sentence, **Hang up** ends it. Nothing is saved, no slot is taken, and no text is sent; the app shows what would have been texted.
- **Setup**: the AI number and forwarding codes for each carrier.

- **Help**: report a problem to the AI technician and read what it did. For the business that runs support this tab is **Support**, with everyone's reports.

- **Calls**: only for the business that runs support. Every call on every line: who called, the number they dialed
  (including the cell it was forwarded from), where the number was issued, and marketing numbers with a plain explanation
  of each. Twilio's call log is fetched once an hour. "Not a customer" leaves a number out of the counts.
  Tap a call to read the whole conversation, or download all of them as a text file. Conversations are saved while the
  call is going on and are never deleted by the app. They live only on the server, so the download is the backup.
  Places come from `lib/area-codes.json`, built from Google's libphonenumber data (Apache License 2.0).

The owner signs in with the business ID and a key (`npm run show-key` prints it).

## The AI technician

When a customer (a business using this service) says something isn't working, the technician looks
into it, fixes what it safely can, tests the fix, and writes one report for the customer and one for us.

```
Customer calls the support number      Customer writes in their app's Help tab
(the usapre profile's AI number)                     │ signed in
      │ report_problem tool, caller ID               │
      └──────────────► ticket ◄──────────────────────┘
                          │
                    AI technician (lib/technician.mjs)
              checks ► fixes or suggests ► tests again ► reports
                          │
        Support tab: report, before and after, Approve / Undo
        Help tab, or calling back: the customer's report
```

| | Signed-in app | Phone (caller ID, which can be faked) | Number not on file |
|---|---|---|---|
| Reconnect the phone line to this server | does it | does it | no |
| Greeting, hours, services, answers, rules, bookings, text alerts | does it, can be undone | waits for approval | no |
| Read what callers said | yes | no | no |
| Bugs in the code, billing, other products, carrier forwarding | reports it | reports it | reports it |

- These limits are enforced in code, not only in the prompt. It has no shell and sees one customer at a time.
- "Fixed" is only accepted after a check that passed following the fix.
- It runs at most 10 times a day, 3 per customer. "Run again" in the Support tab goes past that.
- Reports show in the app, and the phone assistant reads the update to a customer who calls back.
  Texting them needs A2P 10DLC, then `SUPPORT_TEXTS=on`.
- It uses `claude-opus-5-6`, which needs 30-day data retention on the Claude account.

## Run it

Needs Node.js 20.12+.

```bash
cd voicemail-assistant
npm install
cp .env.example .env     # fill in PUBLIC_URL, ANTHROPIC_API_KEY, Twilio keys
npm start                # prints the app URL and each business's key on first run
npm test
```

### Going live for a business

1. **Host the server** somewhere with HTTPS (Render, Railway, Fly.io, a VPS). Set `PUBLIC_URL` to it.
   For a quick trial, run it locally behind a tunnel such as ngrok.
2. **Twilio**: create an account, buy a local number (e.g. a 330 or 216 number for M&A),
   and in Twilio's console turn on the "Predictive and Generative AI/ML Features Addendum",
   which ConversationRelay needs.
3. On the number, set **A call comes in** to Webhook, `POST https://<your server>/voice/incoming`.
4. Put the number in the business profile (`aiNumber` in `data/<id>/profile.json`, as `+1...`).
5. **Texts to the owner**: US carriers require A2P 10DLC registration for business texting from a
   Twilio number. Register it in Twilio, or texts may be blocked. Until then everything still shows
   in the app.
6. Owner opens the app, Setup tab, taps their carrier's "Turn on" button, presses call.
7. Test: call the owner's cell from another phone and let it ring.

### Adding another business

```bash
npm run new-business -- joes-plumbing "Joe's Plumbing" "Joe" 4405551234 +14405550000
```

It prints a sign-in key. The owner fills in the rest in the Business tab. Each business needs its
own Twilio number, because the number that was called is how the server knows which business it is.

## Notes

- **Model**: `AI_MODEL=claude-haiku-5-5` (in `.env.example`) answers fastest. Without it the server uses
  `claude-opus-5-5` at low effort, which is smarter but slower to reply.
- **Voice**: each profile's `voice` is a voice Twilio offers, from Google, Amazon or ElevenLabs
  (formats in `lib/voice.mjs`). We have no account with any of them. Practice calls use the browser's
  best American male voice.
- **Turn-taking**: the assistant waits out breath pauses. On real calls Twilio's turn detection decides
  when the caller is done, "uh-huh" doesn't interrupt, and the server waits longer when the last words
  sound unfinished ("and...", "um"). Anything the caller adds before the assistant starts talking is
  merged into one reply, and if the caller talks, the assistant stops. Practice calls do the same in
  the app.
- **Data** lives in `data/` as JSON files per business (calls, messages, bookings, profile, key).
  That's fine for a handful of businesses; move to a database before selling it widely.
- **Security**: with `TWILIO_AUTH_TOKEN` set, the server rejects webhooks and call websockets that
  aren't signed by Twilio. App keys are per business.
- **Recording/consent**: Ohio is a one-party consent state, but the transcript is kept in the app.
  If businesses in all-party states (e.g. California, Pennsylvania) use it, add a line to the greeting
  such as "this call may be transcribed".
