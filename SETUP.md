# Complete Setup Guide — BGMI Sensitivity Calculator v6.1
### Bhai, yeh padh le ek baar — 30 min mein sab set ho jayega 🔥

---

## ✅ YES — Replace kar sakta hai

**Han, seedha replace kar.**  
Apna purana Netlify folder hata aur yeh naya folder deploy kar.  
Existing URL (`your-site.netlify.app`) wahi rahega — kuch break nahi hoga.

---

## 📋 Architecture Overview

```
User Browser
     │
     ▼
Netlify CDN (Free)
├── index.html + CSS + JS  ← Static files
└── /.netlify/functions/   ← Serverless backend
         │
         ├── create-order.js    → Razorpay API → creates Order ID
         ├── verify-payment.js  → Verifies HMAC signature → saves to DB
         └── check-status.js    → Email lookup → restore access
                  │
                  ▼
           Supabase (Free)
           PostgreSQL DB
           (stores email + tier + payment_id)
```

**No separate server needed.** Sab Netlify pe hi hai.  
Cost = ₹0/month until you hit 125,000 function calls. That's 125K payments — tab tak kaafi hai.

---

## STEP 1 — Supabase Setup (Database)

### 1.1 Account Banao
1. Jao → [supabase.com](https://supabase.com)
2. "Start your project" → GitHub se login karo
3. "New Project" → Name: `bgmi-calc` → Region: `Southeast Asia (Singapore)`
4. **Database password save karo** (important!)
5. Wait 2 min — project create hoga

### 1.2 Table Banao
1. Left sidebar → **SQL Editor** → "New query"
2. `supabase/schema.sql` file ka sara content copy karo
3. Paste karo → **Run** button dabao
4. "Success" dikhega → table ban gayi ✅

### 1.3 API Keys Lo
1. Left sidebar → **Settings** → **API**
2. Copy karo:
   - `Project URL` → yahi hai `SUPABASE_URL`
   - `service_role` key (anon nahi, **service_role**) → yahi hai `SUPABASE_SERVICE_KEY`

⚠️ **service_role key kisi ko mat dikhana** — yeh Netlify env vars mein jayegi, browser mein kabhi nahi.

---

## STEP 2 — Razorpay Setup

### 2.1 Account
1. Jao → [razorpay.com](https://razorpay.com)
2. Sign up → Business details daal (basic info chalega initially)
3. Dashboard → **Settings** → **API Keys**

### 2.2 Keys Lo
**Test mode (abhi ke liye):**
- Key ID:     `rzp_test_XXXXXXXX`
- Key Secret: `XXXXXXXXXXXXXXXX`

**Live mode (payment leni ho tab):**
- KYC complete karo (Aadhar + PAN + bank account)
- Live keys milenge: `rzp_live_XXXXXXXX`

### 2.3 Webhook Setup (Optional but recommended)
1. Razorpay Dashboard → **Settings** → **Webhooks**
2. Add webhook: `https://YOUR-SITE.netlify.app/.netlify/functions/verify-payment`
3. Events: `payment.captured` ✅
4. Secret: same as `RAZORPAY_KEY_SECRET`

Webhook ensure karta hai ki agar user browser band kar de payment ke beech mein, payment still record ho.

---

## STEP 3 — Code Update

### 3.1 Razorpay Key Frontend mein daalo
File: `src/js/config.js`
```js
razorpay: {
  keyId: 'rzp_test_XXXXXXXX',  // ← apna test key daalo
```

⚠️ **Key ID** (not secret) — yeh public hai, browser mein dikhega. That's fine.  
**Key Secret kभी frontend mein mat daalna.**

---

## STEP 4 — Netlify Deploy

### 4.1 Folder Deploy (Easiest — Drag & Drop)
1. Jao → [app.netlify.com](https://app.netlify.com)
2. Apna existing site → **Deploys** tab
3. Naya folder drag karo → drop karo
4. Wait 30 seconds → live ✅

### 4.2 Git se Deploy (Recommended — Auto updates)
```bash
# Agar git nahi hai project mein:
cd bgmi-calc
git init
git add .
git commit -m "v6.1 PMGC Elite with backend"

# GitHub pe new repo banao, then:
git remote add origin https://github.com/YOUR_USERNAME/bgmi-calc.git
git push -u origin main
```
Netlify → **Sites** → **Import from Git** → GitHub → repo select karo → Deploy

### 4.3 Environment Variables Set Karo (CRITICAL)
Netlify Dashboard → Your Site → **Site configuration** → **Environment variables** → **Add variable**

| Key | Value |
|-----|-------|
| `RAZORPAY_KEY_ID` | `rzp_test_XXXXXXXX` |
| `RAZORPAY_KEY_SECRET` | `your_secret_here` |
| `SUPABASE_URL` | `https://xxx.supabase.co` |
| `SUPABASE_SERVICE_KEY` | `eyJ...` (service_role key) |

**Add karne ke baad → Trigger deploy** (Deploy tab → "Trigger deploy")

### 4.4 Verify Functions Deployed
Netlify → **Functions** tab → teen functions dikhne chahiye:
- `create-order`
- `verify-payment`
- `check-status`

---

## STEP 5 — Test Karo

### 5.1 Razorpay Test Payment
Test card:
```
Card Number: 4111 1111 1111 1111
Expiry:      Any future date (e.g., 12/26)
CVV:         Any 3 digits
OTP:         1234 (Razorpay test OTP)
```

### 5.2 Flow Test
1. Site kholo → Form bharo → Generate karo
2. "Unlock Pro ₹99" dabao
3. Email daalo → "Pay ₹99" dabao
4. Test card se pay karo
5. OTP: 1234
6. ✅ Pro unlock hona chahiye

### 5.3 Database Check
Supabase → **Table Editor** → `unlocks` table → record dikhna chahiye

### 5.4 Restore Test
1. Incognito window kholo (ya localStorage clear karo)
2. Site kholo → Unlock modal → "Already paid? Restore"
3. Wahi email daalo
4. ✅ Unlock restore hona chahiye

---

## STEP 6 — Live Karo (Real Payments)

1. **Razorpay KYC:** Dashboard → Settings → Account & Business → Complete KYC
   - Aadhar + PAN + Cancelled cheque/bank statement
   - 2-3 business days mein approve hota hai
2. **Live keys lo:** Settings → API Keys → Live mode
3. **Update env vars:**
   - `RAZORPAY_KEY_ID` → `rzp_live_XXXXXXXX`
   - `RAZORPAY_KEY_SECRET` → live secret
4. **`src/js/config.js` mein key update karo:**
   ```js
   keyId: 'rzp_live_XXXXXXXX',
   ```
5. **Redeploy**

---

## 🔒 Security Summary

| Attack | Protection |
|--------|-----------|
| User changes payment amount in browser | Server-side order creation locks amount |
| User edits localStorage token manually | XOR obfuscation + checksum validation rejects it |
| User fakes a payment success | HMAC signature verification on server |
| User tries same payment twice | `payment_id UNIQUE` constraint in DB |
| Random person tries to access DB | Supabase RLS + service_role key only in backend |

---

## 💰 Revenue Tracking

Supabase Dashboard → **Table Editor** → `unlocks`  
Ya SQL Editor mein:
```sql
SELECT * FROM revenue_summary;
```

Output:
```
tier | total_payments | total_revenue_inr
pro  |             12 |              1188
pmgc |              5 |               995
```

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Install Netlify CLI
npm install -g netlify-cli

# Create .env file
cp .env.example .env
# .env mein apni keys daalo

# Start local dev server (functions bhi chalegi locally)
netlify dev

# Site milegi: http://localhost:8888
# Functions milegi: http://localhost:8888/.netlify/functions/...
```

---

## ❓ Common Issues

**"Order creation failed"**  
→ `RAZORPAY_KEY_ID` aur `RAZORPAY_KEY_SECRET` check karo Netlify env vars mein  
→ Test mode mein test keys use karo, live mode mein live keys

**"Invalid signature"**  
→ `RAZORPAY_KEY_SECRET` galat hai  
→ Prod aur test keys mix mat karo

**"DB error" / restore nahi ho raha**  
→ `SUPABASE_URL` aur `SUPABASE_SERVICE_KEY` check karo  
→ Schema deploy hua ki nahi (`supabase/schema.sql` run kiya tha?)

**Functions nahi dikh rahi Netlify mein**  
→ `netlify.toml` mein `functions = "netlify/functions"` line check karo  
→ `package.json` root mein hai ki nahi  
→ Redeploy karo

**Payments capture ho rahi hain par DB mein nahi aa rahi**  
→ Webhook setup karo (STEP 2.3)  
→ Ya `verify-payment` function logs check karo: Netlify → Functions → `verify-payment` → Logs

---

## 📞 Support

Agar kuch aur atak jaaye:
- Razorpay support: [dashboard.razorpay.com/support](https://dashboard.razorpay.com/support)
- Supabase docs: [supabase.com/docs](https://supabase.com/docs)
- Netlify functions docs: [docs.netlify.com/functions](https://docs.netlify.com/functions/overview/)
