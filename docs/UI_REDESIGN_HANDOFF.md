# Bell Wallet — Hướng dẫn bàn giao: Tối ưu giao diện Website & Extension

> **Dành cho:** Agent ở phiên làm việc tiếp theo.
> **Mục tiêu:** Đưa giao diện **Trang chủ**, **Web App** và **Chrome Extension** của Bell Wallet lên mức *clean, gọn, dễ nhìn, chuyên nghiệp* — ngang tầm hai trang tham chiếu **https://www.adena.app/** và **https://totient-phi.vercel.app/**.
> **Ngôn ngữ trả lời người dùng:** Tiếng Việt. **Ngôn ngữ mặc định của UI:** Tiếng Anh (`en`), có nút chuyển EN ↔ VI.
> **Trạng thái code lúc bàn giao:** repo `C:\Users\Hi\bell-wallet`, nhánh `main`, commit `b79632b` (Extension `v3.0.1`).

---

## 0. Đọc kỹ trước khi làm

1. Đây là việc **thiết kế lại phần trình bày (HTML/CSS/copy)**. **Không** sửa logic ví, mật mã, hợp đồng Soroban, Relayer hay luồng giao dịch. Nếu bắt buộc phải sửa JS, chỉ sửa phần render/DOM.
2. **Không đoán giao diện của trang tham chiếu.** Ở phiên trước, browser subagent **không mở được** 2 trang này (lỗi Chrome `DevToolsActivePort` / remote debugging chưa bật). Các mô tả "Adena/Totient" đang có trong comment CSS là **chưa được kiểm chứng**. Hãy làm **Bước 1** để khảo sát thật trước khi thiết kế.
3. Chỉ **học tinh thần thiết kế** (bố cục, nhịp khoảng trắng, typography, mức độ tiết chế). **Không** sao chép logo, hình ảnh, câu chữ hay code của hai trang đó.
4. Mọi thay đổi phải qua bộ kiểm thử có sẵn (Mục 8) và phải **xem lại bằng ảnh chụp màn hình thật** trước khi báo là xong.

---

## 1. Bước 1 — Khảo sát trang tham chiếu (bắt buộc, làm đầu tiên)

Giao cho **browser subagent** (Model `flash`) với yêu cầu cụ thể:

- Mở `https://www.adena.app/` và `https://totient-phi.vercel.app/`.
- Chụp ảnh ở 2 kích thước: **desktop 1440px** và **mobile 390px** — gồm hero, 1–2 section tính năng, phần download/CTA và footer.
- Ghi lại (bằng quan sát + DevTools computed styles nếu được):
  - Font chữ (family, weight), cỡ chữ heading H1/H2/body, line-height.
  - Bảng màu: nền, bề mặt card, viền, chữ chính/phụ, màu nhấn (accent).
  - Bo góc (radius), độ dày viền, bóng đổ, khoảng cách giữa các section.
  - Bố cục hero, cách trình bày tính năng (grid/bento/list), kiểu nút CTA, kiểu nav.
  - Hiệu ứng chuyển động (nếu có) và mức độ tiết chế.
- Lưu kết quả vào `C:\Users\Hi\bell-wallet\docs\design-reference-notes.md` (+ ảnh trong thư mục artifact của phiên).

**Nếu browser không mở được:** báo rõ cho người dùng là trang bị chặn / không tải được, đề nghị họ bật remote debugging trong Chrome (`chrome://inspect/#remote-debugging`) hoặc gửi ảnh chụp màn hình. **Không bịa nội dung trang.**

Adena (đã xác minh qua tìm kiếm web): ví extension non-custodial cho Gno.land (do Onbloc phát triển), thông điệp chính "Your Gateway to Gnoland", nhấn mạnh tạo ví nhanh, quản lý nhiều tài khoản, bảo mật/riêng tư, có CTA tải cho Chrome/Firefox. Totient: **chưa có thông tin xác minh** — phải xem trực tiếp.

---

## 2. Bối cảnh sản phẩm (để viết copy đúng)

**Bell Wallet** là ví thông minh (smart wallet) trên **Stellar Soroban Protocol 30**:
- Dùng như **ví thường** (Standard Mode), hoặc bật **Quantum Shield** (chữ ký hậu lượng tử ML-DSA-44).
- **Vault riêng + hạn mức chi tiêu theo ngày**, chặn chuyển số lớn tới địa chỉ lạ.
- **Passkey** (vân tay / Face ID) thay cho seed phrase khi dùng hằng ngày.
- **Chế độ kế thừa**: nếu chủ ví không check-in trong N tuần/tháng → tài sản chuyển dần cho người thừa kế.
- **Rút nhanh toàn bộ (Fast Exit)** có xác thực 2 lớp; **Panic Freeze / Duress PIN** (mở ví mồi khi bị ép).
- **Khôi phục Shamir 2-of-3**, **Auto-Yield Pool**, kết nối dApp kiểu Freighter.

**Thông điệp gợi ý (chỉnh sau khi khảo sát):** *"The Stellar wallet that stays safe — even after quantum computers arrive."* Giữ câu ngắn, viết theo **lợi ích người dùng**, đưa thuật ngữ kỹ thuật (ROMix, PBKDF2 600k, CAP-87, ML-DSA-44…) xuống mục **Technology** hoặc phần "Learn more".

---

## 3. Phạm vi & bản đồ file

| Bề mặt | URL live | File chính | Ghi chú |
|---|---|---|---|
| Trang chủ Bell Wallet | https://bell.astroteam.site/wallet/ | [web/index.html](../web/index.html), [web/landing.css](../web/landing.css), [web/landing.js](../web/landing.js) | i18n EN/VI nằm trong `landing.js` (từ điển `vi` trước, `en` sau) |
| Web / Mobile App (PWA) | https://bell.astroteam.site/wallet/app/ | [web/app/index.html](../web/app/index.html), [web/styles.css](../web/styles.css), [web/app/i18n.js](../web/app/i18n.js), [web/wallet.js](../web/wallet.js) | Đang dùng `styles.css?v=2.2.0` — **bộ style cũ, khác hẳn trang chủ** |
| Extension — Popup 384×600 | (Chrome) | [extension/popup.html](../extension/popup.html), [extension/popup.css](../extension/popup.css), [extension/popup.js](../extension/popup.js) | 13 view: `v-home, v-send, v-recv, v-exit, v-swap, v-activity, v-settings, v-set-accounts, v-set-shield, v-set-passcode, v-set-shamir, v-set-contacts, v-set-dapps` |
| Extension — Onboarding 4 bước | (tab mới khi cài) | [extension/onboarding.html](../extension/onboarding.html), [extension/onboarding.css](../extension/onboarding.css), [extension/onboarding.js](../extension/onboarding.js) | |
| Extension — Duyệt giao dịch dApp | (cửa sổ popup) | [extension/approve.html](../extension/approve.html), [extension/approve.js](../extension/approve.js) | Dùng chung `popup.css` |
| i18n Extension | — | [extension/ext-i18n.js](../extension/ext-i18n.js) | Từ điển `en` trước, `vi` sau |

**Ngoài phạm vi** (không đụng trừ khi người dùng yêu cầu): Bell Vault Pro tại `https://bell.astroteam.site/` (repo `C:\Users\Hi\bell-vault`), `contracts/`, `services/relayer`, `web/crypto-ux.js` (logic mã hóa), `web/config.js`.

---

## 4. Hiện trạng — các vấn đề cần xử lý

1. **4 bộ design token rời rạc:** `landing.css`, `styles.css`, `popup.css`, `onboarding.css` mỗi file tự khai báo `:root` với màu `--muted`/`--edge` khác nhau → giao diện thiếu đồng bộ giữa các bề mặt.
2. **Web App lệch tông:** `web/app/` dùng `styles.css` v2.2.0 cũ, không theo trang chủ.
3. **Nền quá "ồn":** nhiều lớp `radial-gradient` chồng nhau (cobalt + cyan + mint) ở body; nên tiết chế (một vầng sáng nhẹ ở hero là đủ).
4. **Copy nặng thuật ngữ ngay ở bề mặt:** ví dụ Onboarding bước 3 hiển thị "Memory-Hard 4MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM", nút "Deploy & Fund Bell Wallet (30 XLM)", log kỹ thuật kiểu terminal. Người dùng phổ thông khó hiểu.
5. **Popup chữ nhỏ và dày đặc:** nhiều chỗ 11–11.5px, khoảng 15 chỗ gán style trực tiếp trong JS (`.style.` trong `popup.js`, vd. `st.style.fontSize = "11.5px"` trong `refreshActivity()`) → khó bảo trì, khó đồng bộ.
6. **Font `Inter` được khai báo nhưng không được tải** (không có file font trong `web/assets/`) → thực tế đang rơi về font hệ thống, hiển thị khác nhau giữa Windows/macOS.
7. **Emoji dùng làm icon** (⚡, 🧩, ✓/✗…) → thiếu nhất quán, trông kém chuyên nghiệp. Nên thay bằng bộ icon SVG nét mảnh tự vẽ/inline.

---

## 5. Nguyên tắc thiết kế mục tiêu ("clean & professional")

- **Tiết chế màu:** nền tối phẳng (navy-đen) + **một màu nhấn duy nhất** (cobalt/blue). Xanh mint/vàng/đỏ chỉ dùng cho trạng thái (success/warning/danger).
- **Viền mảnh 1px** + bề mặt card hơi sáng hơn nền; hạn chế glow, glassmorphism và gradient chữ.
- **Typography rõ ràng:** tối đa 2 font (sans + mono cho địa chỉ/hash), thang cỡ chữ cố định, heading đậm, body dễ đọc (16px web, ≥ 13px popup).
- **Khoảng trắng rộng:** mỗi section **một thông điệp chính**, tối đa 3–4 thẻ tính năng/hàng, section cách nhau 96–128px trên desktop.
- **Copy ngắn, viết theo lợi ích:** heading ≤ 8 từ, mô tả ≤ 2 dòng. Thuật ngữ kỹ thuật → mục Technology / "Learn more" / Pro mode.
- **Icon SVG nét mảnh, đồng bộ** (stroke 1.5px, 20/24px), không dùng emoji làm icon.
- **Chuyển động tinh tế:** fade/slide 150–250ms, không parallax nặng; tôn trọng `prefers-reduced-motion`.
- **Tiếp cận (a11y):** tương phản chữ ≥ 4.5:1 (WCAG AA), focus ring rõ, vùng bấm ≥ 40px (popup) / 44px (mobile).

---

## 6. Design system đề xuất (tạo trước, áp dụng sau)

Tạo **một file token dùng chung** `web/tokens.css` (nguồn duy nhất), rồi:
- `web/index.html` và `web/app/index.html` `<link>` tới `tokens.css` trước file CSS riêng.
- Cập nhật [scripts/build-extension.mjs](../scripts/build-extension.mjs) để **copy `web/tokens.css` → `extension/tokens.css`** (giống cách đang copy `config.js`, `crypto-ux.js`), và `popup.html`, `onboarding.html`, `approve.html` `<link>` tới `tokens.css`.
- Xóa khối `:root` trùng lặp trong `landing.css`, `styles.css`, `popup.css`, `onboarding.css`.

Khung token khởi điểm (**điều chỉnh lại theo kết quả Bước 1**):

```css
:root {
  /* Color */
  --bg: #070b14;          --surface: #0d1424;     --surface-2: #121b2f;
  --border: rgba(255,255,255,0.08);              --border-strong: rgba(255,255,255,0.14);
  --text: #f5f7fb;        --text-2: #a9b4c8;      --text-3: #6f7c94;
  --accent: #2f6bff;      --accent-hover: #4a80ff; --accent-soft: rgba(47,107,255,0.12);
  --success: #34d399;     --warning: #fbbf24;     --danger: #f87171;
  /* Type */
  --font-sans: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
  --fs-xs: 12px; --fs-sm: 13px; --fs-base: 15px; --fs-md: 17px;
  --fs-lg: 20px; --fs-xl: 28px; --fs-2xl: 40px; --fs-3xl: 56px;
  /* Space (lưới 4px) */
  --s-1: 4px; --s-2: 8px; --s-3: 12px; --s-4: 16px; --s-5: 24px; --s-6: 32px; --s-7: 48px; --s-8: 64px; --s-9: 96px;
  /* Radius / Shadow / Motion */
  --r-sm: 8px; --r-md: 12px; --r-lg: 16px; --r-xl: 24px; --r-pill: 999px;
  --shadow-1: 0 1px 2px rgba(0,0,0,0.4); --shadow-2: 0 8px 24px rgba(0,0,0,0.35);
  --ease: cubic-bezier(0.2, 0.7, 0.2, 1); --dur: 180ms;
  color-scheme: dark;
}
```

**Font:** nếu dùng Inter/JetBrains Mono thì **tự host** file `.woff2` (giấy phép SIL OFL) trong `web/assets/fonts/`, khai báo `@font-face` trong `tokens.css`, và để `build-extension.mjs` copy sang `extension/assets/fonts/`. **Tuyệt đối không dùng Google Fonts/CDN.** Nếu không tải được file font, dùng stack `system-ui` và bỏ tên Inter khỏi khai báo.

**Component chuẩn hóa** (đặt trong `tokens.css` hoặc `components.css` dùng chung): `.btn` (primary / secondary / ghost / danger, size sm/md/lg), `.card`, `.input`, `.badge`/`.pill`, `.list-row`, `.tabs`, `.toast`, `.skeleton`, `.icon` (SVG 20/24px).

---

## 7. Kế hoạch theo từng bề mặt

### 7.1 Trang chủ `/wallet/`
Cấu trúc gợi ý (tinh chỉnh theo Bước 1):
1. **Nav** gọn: logo B + "Bell Wallet" · Features · Security · Developers · Download · nút EN/VI · CTA "Get Extension".
2. **Hero**: headline ≤ 8 từ, sub 1–2 dòng, 2 CTA (*Add to Chrome* / *Open Web App*), bên phải là **ảnh chụp thật** popup extension trong khung thiết bị (chụp từ extension sau khi đã làm đẹp — không dùng ảnh AI giả lập UI).
3. **Dải tin cậy**: "Built on Stellar · Open source · Non-custodial · Post-quantum ready".
4. **3–4 tính năng chính** (grid/bento): Daily limits & Vault · Passkey, no seed phrase · Inheritance mode · Quantum Shield.
5. **How it works** — 3 bước: Install → Create wallet in ~30s → Turn on protection when you need it.
6. **Security / Technology**: chỗ dành cho ML-DSA-44, Protocol 30, KDF, Shamir — trình bày gọn, có link GitHub.
7. **Download**: 3 thẻ — Chrome Extension (`.zip`), Android (`.apk`), Web App.
8. **FAQ** (accordion `<details>`), **Footer** tối giản.

Lưu ý:
- Các section id hiện có: `features`, `checks`, `attack-lab`, `developers`, `download`. Nếu đổi/xóa, kiểm tra lại link nav và mọi tham chiếu trong `landing.js`.
- Có thể **gỡ "Attack Lab"/demo tương tác** khỏi trang chủ nếu làm rối — chuyển nó sang Web App (Pro mode). Hỏi người dùng nếu không chắc.
- Mỗi chuỗi hiển thị phải có `data-i18n="key"` và có key đó trong **cả** từ điển `vi` và `en` của `landing.js`.

### 7.2 Web App `/wallet/app/`
- Chuyển sang `tokens.css`; viết lại `styles.css` theo cùng ngôn ngữ thiết kế với trang chủ.
- **Simple Mode (mặc định)**: chỉ số dư, Send/Receive, hoạt động gần đây, trạng thái bảo vệ. **Pro/Lab Mode**: gom các panel kỹ thuật vào nhóm có thể thu gọn.
- Bố cục: desktop 2 cột (sidebar điều hướng + nội dung), mobile 1 cột với bottom nav.

### 7.3 Extension — Popup (384×600, cố định)
- **Header 52px**: avatar/tên tài khoản (bấm để đổi tài khoản) · pill trạng thái mạng "Testnet" · nút khóa.
- **Home**: số dư lớn (32–36px, đậm) + giá trị USD; **4 nút hành động tròn** có nhãn (Send · Receive · Swap · Exit) — icon SVG; thẻ trạng thái bảo vệ 1 dòng (vd. "Quantum Shield on · 3.2 / 5 XLM today" + thanh tiến độ); danh sách tài sản dạng `list-row`.
- **Bottom dock 56px**: Home · Swap · Activity · Settings — icon + nhãn, trạng thái active rõ ràng.
- **Settings**: danh sách nhóm kiểu iOS (Account · Security · Recovery · Connected apps · Preferences · About), mỗi dòng có icon + chevron; trang con có nút Back ở header.
- **Activity**: nhóm theo ngày, icon theo loại giao dịch, hash ở dạng mono rút gọn; có empty state và skeleton khi tải.
- Cỡ chữ tối thiểu 12px, body 13–14px; **bỏ mọi `element.style.*` trong `popup.js`**, thay bằng class CSS.
- Không để thanh cuộn ngang; vùng nội dung cuộn dọc riêng, header & dock cố định.

### 7.4 Extension — Onboarding (tab toàn màn hình)
- Card giữa màn hình, rộng tối đa 520px, stepper 4 bước ở trên, nút Back/Next cố định ở cuối card.
- Viết lại copy thân thiện. Ví dụ bước 3: tiêu đề "Set a passcode", mô tả "Used to unlock Bell Wallet on this browser." Chi tiết KDF để trong `<details>` "How is it protected?".
- Nút "Deploy & Fund Bell Wallet (30 XLM)" → "Create wallet". **Thay log kiểu terminal** bằng checklist tiến trình thân thiện (Creating account → Setting up smart wallet → Adding test funds → Turning on protection), mỗi mục có spinner/✓ bằng SVG; hash giao dịch chỉ hiện trong "Show details".
- Giữ nguyên logic trong `onboarding.js`, chỉ đổi cách render (hàm `append()` có thể map nhãn kỹ thuật → bước thân thiện).

### 7.5 Extension — Approve
- Bố cục kiểu "transaction review": origin dApp + favicon/chữ cái đầu, loại yêu cầu, số tiền/địa chỉ nổi bật, cảnh báo rủi ro (màu warning/danger), 2 nút Reject / Approve cố định ở đáy.

---

## 8. Ràng buộc kỹ thuật bắt buộc (vi phạm = test fail hoặc lỗi bảo mật)

- **Manifest V3 CSP** `script-src 'self'`: **không** `<script>` inline, **không** thuộc tính `onclick=`/`on*=` trong HTML, **không** `eval` / `new Function`.
- **Không CDN / không tài nguyên ngoài** (font, icon, ảnh, JS) ở mọi HTML.
- **Không gán `.innerHTML`** trong extension và `landing.js` (dùng `textContent`, `createElement`, `replaceChildren`; SVG dùng `DOMParser` như `renderSafeQr`).
- **Giữ nguyên mọi `id` mà JS đang dùng.** Trước khi đổi HTML, liệt kê id bằng:
  `Select-String -Path extension\popup.js -Pattern 'el\("([^"]+)"\)' -AllMatches | % { $_.Matches } | % { $_.Groups[1].Value } | Sort-Object -Unique`
  (làm tương tự cho `onboarding.js`, `approve.js`, `landing.js`, `web/wallet.js` với `el(`/`getElementById(`).
- **i18n parity 100%**: mọi `data-i18n` / `data-i18n-ph` phải có key ở cả EN và VI (test tự kiểm tra). Tiếng Việt thường dài hơn 20–30% → kiểm tra tràn chữ ở cả hai ngôn ngữ.
- **Nguồn chung nằm ở `web/`**: `config.js`, `crypto-ux.js`, icon, vendor (và `tokens.css`/fonts nếu thêm) được `build-extension.mjs` **copy đè** sang `extension/`. **Sửa ở `web/`, không sửa bản trong `extension/`.**
- **Không dùng biểu thức `new sdk().X`** (lỗi thứ tự toán tử đã gây bug `sdk is not a constructor` ở v3.0.0; test hiện chặn mẫu này).
- **PowerShell 5.1**: không dùng `&&` / `||`; dùng `;` và kiểm tra `$LASTEXITCODE`.

---

## 9. Quy trình làm việc & kiểm chứng

### 9.1 Chạy local
```powershell
Set-Location 'C:\Users\Hi\bell-wallet'
# Xem trang chủ + web app
python -m http.server 8080 --directory web   # http://localhost:8080/  và  http://localhost:8080/app/
```
- Xem bằng **browser subagent** ở 3 kích thước: **390px**, **768px**, **1440px**; chụp ảnh và tự soi lỗi (tràn chữ, lệch lưới, tương phản).
- **Extension:** popup dùng API `chrome.*` nên không chạy đúng khi mở như trang web thường. Cách xem:
  - (a) Nhờ người dùng `chrome://extensions` → **Load unpacked** thư mục `extension/` → bấm Reload sau mỗi lần build, rồi gửi ảnh chụp; hoặc
  - (b) Tạo **preview harness chỉ để xem** trong thư mục scratch của phiên (KHÔNG nằm trong `extension/`, KHÔNG đóng gói): copy `popup.html` + css, thêm 1 file `chrome-stub.js` giả lập `chrome.storage`/`chrome.runtime` trả dữ liệu mẫu, mở bằng http.server ở viewport 384×600.

### 9.2 Build & test (bắt buộc pass trước khi deploy)
```powershell
Set-Location 'C:\Users\Hi\bell-wallet'
node scripts/build-extension.mjs; if ($LASTEXITCODE -ne 0) { exit 1 }
node scripts/test-extension.mjs; if ($LASTEXITCODE -ne 0) { exit 1 }
```
Kết quả mong đợi: `I18N_PARITY_OK HOMEPAGE`, `I18N_PARITY_OK WEB_APP`, `I18N_PARITY_OK EXTENSION`, `CRYPTO_KDF_V3_OK`, `ALL_EXTENSION_MOBILE_WEB_TESTS_PASS`.

### 9.3 Checklist hình ảnh (tự kiểm trước khi báo xong)
- [ ] Không có thanh cuộn ngang ở 390px; popup không tràn 384×600.
- [ ] EN và VI đều không tràn/vỡ dòng xấu ở nút, tab, heading.
- [ ] Tương phản chữ phụ trên nền ≥ 4.5:1; focus ring thấy rõ khi dùng Tab.
- [ ] Không còn emoji làm icon; icon cùng nét, cùng kích thước.
- [ ] Ba bề mặt (trang chủ, web app, extension) nhìn như **cùng một thương hiệu** (cùng token, nút, card).
- [ ] Logo B (xanh blue + trắng, nét dày, không chân) giữ nguyên nhận diện — file `web/assets/logo.svg`.

---

## 10. Phát hành & triển khai

1. **Tăng phiên bản** extension: `extension/manifest.json` `3.0.1` → `3.1.0`. Cập nhật mọi link tải `bell-wallet-extension-v3.0.1.zip` trong `web/index.html` (4 chỗ) và chuỗi `dl1_s1` (EN + VI) trong `web/landing.js`. Tăng query cache-bust `?v=` cho CSS/JS đã sửa.
2. Build + test (Mục 9.2).
3. **Deploy lên VPS** bằng helper có sẵn:
   `C:\Users\Hi\.gemini\antigravity\brain\187ffe5a-119d-419b-ab0d-f2001dad213d\scratch\deploy_vps.py` (chế độ `sync_wallet` cho `/wallet/`; `sync_web` cho Bell Vault Pro).
   Script đọc mật khẩu từ biến môi trường `VPS_PASS`. **Mật khẩu không được ghi vào repo/tài liệu** — lấy từ người dùng. Mẫu:
   ```powershell
   $env:VPS_PASS = '<hỏi người dùng>'
   try { python '<đường dẫn deploy_vps.py>' sync_wallet } finally { Remove-Item Env:VPS_PASS -ErrorAction SilentlyContinue }
   ```
   VPS: `104.238.176.108` (user `root`), web root `/var/www/bell.astroteam.site/wallet`.
4. Kiểm tra live: `HEAD` trả `200` cho `/wallet/`, `/wallet/app/`, `/wallet/downloads/bell-wallet-extension-v3.1.0.zip`; mở lại bằng browser subagent và chụp ảnh.
5. Git: commit trên `main`, push `JustinX2016/bell-wallet` **chỉ khi người dùng đồng ý**; có thể tạo tag/release `v3.1.0` (`gh release create v3.1.0 dist\bell-wallet-extension-v3.1.0.zip ...`). Không commit file trong `dist/` (đã có trong `.gitignore`).

---

## 11. Definition of Done

- [ ] Có `docs/design-reference-notes.md` với ảnh + ghi chú thật từ 2 trang tham chiếu.
- [ ] Có `web/tokens.css` dùng chung cho cả 3 bề mặt; không còn khối `:root` trùng lặp.
- [ ] Trang chủ, Web App, Popup, Onboarding, Approve được làm lại theo Mục 5–7.
- [ ] Copy rút gọn, viết theo lợi ích; thuật ngữ kỹ thuật nằm trong Technology / "Learn more" / Pro mode.
- [ ] Toàn bộ test Mục 9.2 PASS; checklist Mục 9.3 đạt; có ảnh chụp trước/sau cho người dùng xem.
- [ ] Đã deploy và xác minh live (nếu người dùng đồng ý), extension `v3.1.0` có link tải hoạt động.
- [ ] Báo cáo cho người dùng bằng tiếng Việt, ngắn gọn, kèm ảnh trước/sau và những điểm còn cần họ quyết định.

---

## 12. Prompt mẫu để mở phiên mới

> Đọc `C:\Users\Hi\bell-wallet\docs\UI_REDESIGN_HANDOFF.md` và làm theo từ Bước 1. Khảo sát https://www.adena.app/ và https://totient-phi.vercel.app/ bằng browser, ghi lại design notes, rồi đề xuất cho tôi xem 1 bản design system + bố cục trang chủ & popup trước khi sửa code. Sau khi tôi duyệt thì triển khai cho trang chủ /wallet/, web app /wallet/app/ và extension, chạy test, chụp ảnh trước/sau.

Gợi ý cho người dùng: việc này nhiều bước — có thể dùng `/plan` để duyệt kế hoạch trước, hoặc `/goal` nếu muốn agent làm liền một mạch tới khi xong.
