import { WALLET_CONFIG } from "./config.js?v=2.3.1";
import { renderQrSvg } from "./crypto-ux.js?v=2.3.1";

const el = (id) => document.getElementById(id);
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const LANG_KEY = "bell_wallet_lang";

let currentLang = (localStorage.getItem(LANG_KEY) === "en") ? "en" : "vi";
let currentPreview = "shield";
let currentCheck = 0;
let currentLabCase = "x402_unpaid";
let activeCodeTab = "connect";
let liveOracleUsd = 0.1205;

const I18N = {
  vi: {
    page_title: "Bell Wallet — Cổng Ví Hậu Lượng Tử cho Stellar Protocol 30",
    nav_feat: "Tính năng",
    nav_checks: "5 Lớp Xác thực",
    nav_lab: "Verification Lab",
    nav_dev: "Developers",
    nav_dl: "Tải Extension & App",
    nav_cta: "Mở Ví Web →",
    hero_pill: "STELLAR PROTOCOL 30 · CAP-87 ML-DSA-44 · SEP-55 VERIFIED",
    hero_h1_a: "Cổng ví hậu lượng tử",
    hero_h1_b: "mượt như ví thường, chắc như két sắt.",
    hero_sub: "Chi tiêu 0 gas bằng Passkey mỗi ngày, nâng cấp khiên NIST FIPS 204 ML-DSA-44 trong 1 chạm. Tích hợp hạn mức ngày, danh bạ tin cậy, Duress PIN, AI Agent x402 và Rút nhanh 100% hai lộ trình.",
    cta_ext: "Tải Chrome Extension (v2.2)",
    cta_web: "Mở Bell Wallet Web App →",
    cta_apk: "Tải Android APK (Signed)",
    tel_1: "Block mới nhất trên Stellar Testnet",
    tel_2: "Oracle Price Guard (XLM / USDC)",
    tel_3: "Quỹ Tài trợ Gas 0 XLM",
    tel_4: "Bảo chứng On-Chain & x402",
    stage_title: "Trải nghiệm 3 chế độ trực tiếp · Bell Wallet Smart Account",
    mode_1: "1. Ví Thường",
    mode_2: "2. Khiên PQ (ML-DSA-44)",
    mode_3: "3. Duress PIN (Ví mồi)",
    feat_tag: "VÍ HẬU LƯỢNG TỬ TẤT CẢ TRONG MỘT",
    feat_h2: "Mọi tính năng bạn cần cho tài sản số — gói gọn trong một giao diện tinh sạch",
    feat_lead: "Thiết kế cho người dùng phổ thông không cần thuộc lòng seed phrase, nhưng đủ chiều sâu mật mã để bảo vệ tài sản dài hạn nhiều thập kỷ.",
    b1_tag: "01 · CHI TIÊU & DANH BẠ TIN CẬY",
    b1_h3: "Chuyển tiền 0 gas với Pre-Flight Guard & Danh bạ Tin cậy",
    b1_p: "Mô phỏng giao dịch trước khi ký. Địa chỉ quen trong Sổ Tin cậy được chi trọn hạn mức ngày; địa chỉ lạ bị khóa ở trần riêng để giảm rủi ro chuyển nhầm.",
    b1_u1: "Gửi 2.00 XLM → GFRIEND…9K2A (Trusted)",
    b1_t1: "✓ 0 XLM Gas · Passkey",
    b1_u2: "Gửi 5.00 XLM → GSTRANGER…8X1Q (Ví mới)",
    b1_t2: "⛔ Chặn: Vượt trần 2 XLM",
    b1_u3: "Điểm danh kế thừa ngầm (Passive Check-In)",
    b1_t3: "↻ Tự gia hạn +90 ngày",
    b2_tag: "02 · THANH KHOẢN KHẨN CẤP",
    b2_h3: "Rút 100% trong 5 giây + Tự kéo Yield",
    b2_p: "Không bao giờ bị kẹt tiền: dùng 2FA (Owner/Passkey + ML-DSA-44) quét sạch mọi tài sản trong 1 block, tự động thu hồi gốc từ Yield Adapter trước khi chuyển đi.",
    b2_u1: "Lộ trình A · 2FA Tức thì",
    b2_t1: "~5 giây · 100%",
    b2_u2: "Lộ trình B · Cooldown + Watchdog",
    b2_t2: "Không cần khóa lạnh",
    b2_u3: "Auto-Unwind Yield Adapter",
    b2_t3: "✓ Tự động trước sweep",
    b3_tag: "03 · AI AGENT x402 / GIA ĐÌNH",
    b3_h3: "Thẻ phụ có trần & Whitelist",
    b3_p: "Cấp thẻ cho gia đình hoặc AI Agent tự trả API HTTP 402 trong ngân sách cố định, chỉ tới merchant được duyệt và tắt 1 chạm.",
    b3_u2: "Merchant ngoài danh sách",
    b4_tag: "04 · DEX SWAP & ORACLE GUARD",
    b4_h3: "Đổi XLM · USDC · EURC tức thì",
    b4_p: "Báo giá trực tiếp từ Stellar Horizon DEX, bảo vệ trượt giá 1% và giám sát Peg theo thời gian thực.",
    b5_tag: "05 · BẢO VỆ CƯỠNG ÉP & KHÔI PHỤC",
    b5_h3: "Duress PIN & Thẻ lạnh NFC",
    b5_p: "Nhập PIN phụ mở ví mồi 12.5 XLM và khóa két ngầm. Mất máy vẫn khôi phục bằng 2-of-3 Guardians ML-DSA & Shamir NFC.",
    b5_u1: "Khi nhập Duress PIN",
    b5_t1: "Khóa cả Rút nhanh",
    chk_tag: "CÔNG NGHỆ XÁC THỰC ON-CHAIN · PROTOCOL 30",
    chk_h2: "5 lớp kiểm duyệt, trong duy nhất một giao dịch.",
    chk_lead: "Mọi thao tác trên Bell Wallet đều đi qua đủ 5 chốt chặn mật mã ngay trong hợp đồng Soroban. Chỉ cần 1 chốt không đạt, toàn bộ giao dịch bị hủy tức thì.",
    c1_t: "01 · Xác thực Hậu Lượng Tử (CAP-87)",
    c1_d: "Ngữ cảnh tách riêng khỏi Bell Vault (BW-08), ràng buộc network_id || wallet_strkey || action || nonce chống phát lại xuyên chuỗi.",
    c2_t: "02 · Kiểm duyệt WebAuthn Passkey (CAP-51)",
    c2_d: "Kiểm tra khung JSON {...}, bắt buộc cờ User Present (UP) và từ chối tuyệt đối \"crossOrigin\":true (BW-04).",
    c3_t: "03 · Chốt Khóa Khẩn & Duress Guard (BW-01)",
    c3_d: "Khi kích hoạt Duress PIN hoặc Panic Freeze, kể cả lệnh Rút nhanh 100% cũng bị hợp đồng khóa chặt cho tới khi mở khóa bằng ML-DSA-44.",
    c4_t: "04 · Trần Ví Mới & Hạn mức Chu kỳ (BW-07)",
    c4_d: "Tách biệt hoàn toàn địa chỉ trong Sổ Tin cậy và ví lạ; hạn mức ngày tính theo cửa sổ cố định budget_epoch không thể lách bằng check-in.",
    c5_t: "05 · Khóa Quorum 2-of-3 & Auto-Yield Unwind (BW-02)",
    c5_d: "Khi nâng cấp 2-of-3 Guardians, mọi đường tắt 1 chữ ký bị vô hiệu hóa; khi rút 100%, hợp đồng tự kéo vốn từ Yield Adapter về trước khi quét sạch.",
    lab_tag: "VERIFICATION LAB TRỰC TIẾP · 8/8 CHỐT BẢO MẬT (BW-01 → BW-08)",
    lab_h2: "Tự tay kiểm chứng các chốt chặn bảo mật trực tiếp ngay trên trang.",
    lab_lead: "Chọn bất kỳ tình huống kiểm thử nào dưới đây để gọi trực tiếp API live hoặc xem bằng chứng REVERT đã xác minh trên Stellar Protocol 30 Testnet.",
    a1_t: "1. Gọi Paid API x402 khi chưa thanh toán",
    a1_s: "Gọi GET /api/x402/market-intel thật → máy chủ yêu cầu HTTP 402",
    a2_t: "2. Gửi lại biên lai TX đã sử dụng (Anti-Replay)",
    a2_s: "Dùng lại TX 1b780163…db82d đã xác thực → bị từ chối HTTP 409",
    a3_t: "3. Kiểm thử chặn Webhook nội bộ (BW-03)",
    a3_s: "Gọi POST /api/watchdog/register với URL nội bộ → bị từ chối HTTP 400",
    a4_t: "4. Kiểm thử Rút nhanh 100% khi bật Duress Lock (BW-01)",
    a4_s: "Bằng chứng hợp đồng Soroban Protocol 30 REVERT on-chain",
    a5_t: "5. Kiểm thử vượt trần ví lạ & Merchant ngoài danh sách (BW-07)",
    a5_s: "Bằng chứng hợp đồng từ chối cả chuyển khoản lạ lẫn Sub-Card sai merchant",
    lab_rerun: "Chạy lại",
    lab_audit: "Xem Audit Report ↗",
    p1_t: "100% Mã nguồn mở & SEP-55",
    p1_p: "Mỗi bản Wasm phát hành đều gắn chữ ký chứng thực nguồn build trên GitHub Actions.",
    p2_t: "Tự quản hoàn toàn (Zero Custody)",
    p2_p: "Khóa ML-DSA-44 mã hóa cục bộ PBKDF2 200k + AES-256-GCM, không bao giờ rời thiết bị.",
    p3_t: "Luôn biết mình đang ký gì",
    p3_p: "Pre-Flight Guard giải mã rõ người nhận, hạn mức và Origin trước khi cho phép ký.",
    p4_t: "Kháng Lượng Tử & Thẻ Lạnh NFC",
    p4_p: "Hỗ trợ chia mảnh Shamir 2-of-3 lên thẻ NFC cứng và bảo vệ cưỡng ép Duress PIN.",
    dev_tag: "DÀNH CHO NHÀ PHÁT TRIỂN STELLAR",
    dev_h2: "Tích hợp Bell Wallet & thanh toán AI Agent chỉ trong vài dòng code.",
    dev_lead: "Extension tự cung cấp window.bellWallet (tương thích chuẩn SEP-43 / Freighter) cho mọi dApp Stellar, hỗ trợ ký cả Ed25519 lẫn chữ ký hậu lượng tử ML-DSA-44.",
    copy_code: "Copy Code",
    copied_code: "✓ Đã Copy",
    try_vault: "Thử trên Bell Vault Pro ↗",
    dl_tag: "ĐA NỀN TẢNG · ĐỒNG BỘ MỘT FILE BACKUP",
    dl_h2: "Cài đặt Bell Wallet trên Trình duyệt, Điện thoại hoặc chạy ngay trên Web",
    dl_lead: "Di chuyển tài khoản linh hoạt giữa Chrome Extension, Android/iOS và Web PWA bằng file mã hóa .bellkey.json (AES-256-GCM).",
    dl1_p: "Popup bảo mật PIN/Duress, Multi-Asset Swap trên Stellar DEX, Pre-Flight Guard và dApp Connector window.bellWallet.",
    dl1_s1: "Tải file bell-wallet-extension-v2.2.0.zip và giải nén.",
    dl1_s2: "Mở chrome://extensions → bật Developer mode.",
    dl1_s3: "Chọn Load unpacked → chọn thư mục vừa giải nén.",
    dl1_b1: "Tải Extension (.zip)",
    dl1_b2: "Kết nối thử",
    dl1_b3: "Ký ML-DSA-44",
    dl2_p: "Tích hợp Camera quét QR SEP-7, thông báo bảo mật màn hình khóa, rung Haptic và thẻ lạnh NFC Shamir 2-of-3.",
    dl2_qrt: "Quét mở trên iPhone / Android",
    dl2_qrp: "Mở Camera điện thoại quét QR để chạy bản PWA Offline & thêm vào màn hình chính.",
    dl2_b1: "Tải Android APK (3.4 MB)",
    dl3_tag: "WEB PWA · KHÔNG CẦN CÀI ĐẶT",
    dl3_p: "Tạo ví Testnet 30 XLM trong 15 giây, trải nghiệm trọn bộ 5 tab tính năng: Passkey WebAuthn, AI Agent x402, Swap DEX, 2-of-3 Social Recovery & Kế thừa Merkle.",
    dl3_s1: "100% Zero-CDN · Service Worker chạy offline.",
    dl3_s2: "Tương tác thật trên Stellar Protocol 30 Testnet.",
    dl3_s3: "Hợp đồng trực tiếp: ",
    dl3_b1: "Mở Bell Wallet App Ngay →",
    res_h2: "Tài liệu kiểm chứng & Hệ sinh thái mở",
    r1_p: "Toàn bộ mã nguồn hợp đồng Rust Protocol 30, Chrome Extension & Capacitor Mobile.",
    r2_p: "Báo cáo 8/8 chốt bảo mật (BW-01 → BW-08), 10K ca fuzzing và kết quả kiểm thử.",
    r3_p: "Chứng thực chữ ký Wasm tái lập tự động qua GitHub Actions + stellar-cli v30.",
    r4_p: "Bản trình bày giải pháp, kịch bản video 3 phút và liên kết kiểm chứng giám khảo.",
    foot_tag: "Ví Thông Minh Hậu Lượng Tử trên Stellar Protocol 30",
    ft_app: "Web App",
    ft_priv: "Chính sách bảo mật",
    ext_idle: "Cài Extension rồi bấm \"Kết nối thử\" để mở hộp thoại duyệt trực tiếp ngay tại đây.",
    ext_found: "✓ Đã phát hiện Bell Wallet Extension v{v}! Bấm \"Kết nối thử\" để mở hộp thoại duyệt.",
    ext_missing: "Chưa phát hiện Extension trên trình duyệt này. Tải .zip, giải nén → chrome://extensions → Load unpacked rồi tải lại trang!",
    ext_opening: "Đang mở hộp thoại Pre-Flight trên Bell Wallet Extension…",
    ext_ok: "✓ KẾT NỐI THÀNH CÔNG:\n",
  },
  en: {
    page_title: "Bell Wallet — Your Post-Quantum Gateway to Stellar Protocol 30",
    nav_feat: "Features",
    nav_checks: "5 On-Chain Checks",
    nav_lab: "Verification Lab",
    nav_dev: "Developers",
    nav_dl: "Extension & Mobile",
    nav_cta: "Launch Web App →",
    hero_pill: "STELLAR PROTOCOL 30 · CAP-87 ML-DSA-44 · SEP-55 VERIFIED",
    hero_h1_a: "Your Post-Quantum Gateway",
    hero_h1_b: "smooth as everyday cash, hardened like a vault.",
    hero_sub: "Spend gaslessly with Passkeys every day and toggle NIST FIPS 204 ML-DSA-44 protection in one tap. Includes daily caps, Trusted Contacts, Duress Decoy PIN, x402 AI Agents, and 5-second Dual-Path 100% Fast Exit.",
    cta_ext: "Download Chrome Extension (v2.2)",
    cta_web: "Launch Bell Wallet Web App →",
    cta_apk: "Download Android APK (Signed)",
    tel_1: "Latest Ledger on Stellar Testnet",
    tel_2: "Oracle Price Guard (XLM / USDC)",
    tel_3: "0-XLM Gas Sponsor Pool",
    tel_4: "On-Chain Proof & x402",
    stage_title: "Interactive 3-Mode Preview · Bell Wallet Smart Account",
    mode_1: "1. Standard Mode",
    mode_2: "2. PQ Shield (ML-DSA-44)",
    mode_3: "3. Duress PIN (Decoy)",
    feat_tag: "THE ALL-IN-ONE POST-QUANTUM WALLET",
    feat_h2: "Everything you need for digital assets — in one clean interface",
    feat_lead: "Built for everyday users without memorizing seed phrases, yet cryptographically engineered to safeguard long-term wealth for decades.",
    b1_tag: "01 · SPENDING & TRUSTED CONTACTS",
    b1_h3: "Gasless transfers with Pre-Flight Guard & Trusted Contacts",
    b1_p: "Simulate every transfer before signing. Trusted addresses unlock your full daily limit; unknown destinations stay capped to reduce misdirected or spoofed sends.",
    b1_u1: "Send 2.00 XLM → GFRIEND…9K2A (Trusted)",
    b1_t1: "✓ 0 XLM Gas · Passkey",
    b1_u2: "Send 5.00 XLM → GSTRANGER…8X1Q (Unknown)",
    b1_t2: "⛔ Blocked: Exceeds 2 XLM cap",
    b1_u3: "Passive Inheritance Check-In",
    b1_t3: "↻ Auto-extended +90 days",
    b2_tag: "02 · INSTANT FULL LIQUIDITY",
    b2_h3: "100% Fast Exit in 5 seconds + Auto-Yield Unwind",
    b2_p: "Never feel trapped: use 2FA (Owner/Passkey + ML-DSA-44) to sweep 100% of every asset in 1 ledger, automatically recalling deployed Yield principal first.",
    b2_u1: "Path A · Instant 2FA Exit",
    b2_t1: "~5 sec · 100% sweep",
    b2_u2: "Path B · Cooldown + Watchdog",
    b2_t2: "No cold key required",
    b2_u3: "Auto-Unwind Yield Adapter",
    b2_t3: "✓ Automatic before sweep",
    b3_tag: "03 · AI AGENT x402 / FAMILY",
    b3_h3: "Budgeted Sub-Cards & Whitelist",
    b3_p: "Issue scoped cards for family members or autonomous x402 AI Agents with fixed-window limits, merchant whitelists, and a 1-tap kill-switch.",
    b3_u2: "Unapproved merchant",
    b4_tag: "04 · DEX SWAP & ORACLE GUARD",
    b4_h3: "Swap XLM · USDC · EURC natively",
    b4_p: "Live quotes directly from Stellar Horizon DEX with 1% slippage protection and real-time stablecoin Peg Guard monitoring.",
    b5_tag: "05 · DURESS DEFENSE & RECOVERY",
    b5_h3: "Duress PIN & NFC Cold Card",
    b5_p: "Enter a secondary PIN to reveal a 12.5 XLM Decoy wallet while silently locking the real vault. Recover lost devices via 2-of-3 ML-DSA Guardians & Shamir NFC.",
    b5_u1: "When Duress PIN is entered",
    b5_t1: "Blocks even Instant Exit",
    chk_tag: "ON-CHAIN VERIFICATION · STELLAR PROTOCOL 30",
    chk_h2: "Five checks, one transaction.",
    chk_lead: "Every protected Bell Wallet operation passes through all five cryptographic gates inside the Soroban contract. If any single check fails, nothing moves.",
    c1_t: "01 · Post-Quantum Verification (CAP-87)",
    c1_d: "Isolated domain context separate from Bell Vault (BW-08), binding network_id || wallet_strkey || action || nonce against cross-chain replay.",
    c2_t: "02 · WebAuthn Passkey Verification (CAP-51)",
    c2_d: "Validates JSON {...} framing, requires the User Present (UP) flag, and strictly rejects \"crossOrigin\":true payloads (BW-04).",
    c3_t: "03 · Freeze & Duress Guard (BW-01)",
    c3_d: "Under Duress PIN or Panic Freeze, even Instant 100% Exit is strictly blocked by the contract until explicitly unfrozen with ML-DSA-44.",
    c4_t: "04 · Unknown-Address Cap & Fixed Window (BW-07)",
    c4_d: "Separates Trusted Contacts from unknown destinations; daily spending uses fixed budget_epoch windows that check-ins cannot reset.",
    c5_t: "05 · 2-of-3 Quorum Lock & Auto-Yield Unwind (BW-02)",
    c5_d: "Once upgraded to 2-of-3 Guardians, all 1-signature shortcuts are disabled; 100% sweeps automatically recall Yield Adapter funds first.",
    lab_tag: "LIVE VERIFICATION LAB · 8/8 HARDENED GATES (BW-01 → BW-08)",
    lab_h2: "Test our live security gates right here in your browser.",
    lab_lead: "Select any scenario below to send a real live request to our hardened API or inspect verified Protocol 30 Testnet REVERT proofs.",
    a1_t: "1. Call x402 Paid API without payment",
    a1_s: "Sends live GET /api/x402/market-intel → server responds HTTP 402",
    a2_t: "2. Reuse a consumed TX receipt (Anti-Replay)",
    a2_s: "Re-submits used TX 1b780163…db82d → rejected with HTTP 409",
    a3_t: "3. Reject private/local Webhook URL (BW-03)",
    a3_s: "Sends live POST /api/watchdog/register with internal URL → HTTP 400",
    a4_t: "4. Instant 100% Exit while Duress Locked (BW-01)",
    a4_s: "Verified Soroban Protocol 30 on-chain REVERT proof",
    a5_t: "5. Unknown-recipient cap & unapproved AI merchant (BW-07)",
    a5_s: "Verified on-chain REVERT proofs for both transfers and Sub-Cards",
    lab_rerun: "Run again",
    lab_audit: "Read Audit Report ↗",
    p1_t: "100% Open-Source & SEP-55",
    p1_p: "Every Wasm release carries signed GitHub Actions build provenance attestation.",
    p2_t: "Full Self-Custody (Zero Custody)",
    p2_p: "ML-DSA-44 keys stay encrypted locally with PBKDF2 200k + AES-256-GCM.",
    p3_t: "Always Know What You Sign",
    p3_p: "Pre-Flight Guard clearly surfaces recipient trust, budget impact, and Origin before signing.",
    p4_t: "Quantum-Safe & NFC Cold Card",
    p4_p: "Split recovery keys into 2-of-3 Shamir NFC shares with Duress PIN coercion defense.",
    dev_tag: "BUILT FOR STELLAR DEVELOPERS",
    dev_h2: "Integrate Bell Wallet & AI Agent payments in a few lines of code.",
    dev_lead: "The Extension exposes window.bellWallet (SEP-43 / Freighter compatible) for any Stellar dApp, supporting both Ed25519 transactions and ML-DSA-44 post-quantum signatures.",
    copy_code: "Copy Code",
    copied_code: "✓ Copied",
    try_vault: "Test on Bell Vault Pro ↗",
    dl_tag: "MULTI-PLATFORM · ONE ENCRYPTED BACKUP",
    dl_h2: "Install Bell Wallet on Browser, Mobile, or run instantly on Web",
    dl_lead: "Move seamlessly across Chrome Extension, Android/iOS, and Web PWA using one encrypted .bellkey.json file (AES-256-GCM).",
    dl1_p: "PIN/Duress popup, Multi-Asset Stellar DEX Swap, Pre-Flight Guard, and window.bellWallet dApp Connector.",
    dl1_s1: "Download bell-wallet-extension-v2.2.0.zip and unzip it.",
    dl1_s2: "Open chrome://extensions and enable Developer mode.",
    dl1_s3: "Click Load unpacked and select the extracted folder.",
    dl1_b1: "Download Extension (.zip)",
    dl1_b2: "Test Connect",
    dl1_b3: "Sign ML-DSA-44",
    dl2_p: "Includes SEP-7 Camera QR scanner, native lock-screen security alerts, Haptics, and Shamir 2-of-3 NFC Cold Card support.",
    dl2_qrt: "Scan on iPhone / Android",
    dl2_qrp: "Point your phone camera here to open the Offline PWA & Add to Home Screen.",
    dl2_b1: "Download Android APK (3.4 MB)",
    dl3_tag: "WEB PWA · ZERO INSTALL",
    dl3_p: "Spin up a funded 30 XLM Testnet wallet in 15 seconds and explore all 5 tabs: WebAuthn Passkeys, x402 AI Agents, DEX Swap, 2-of-3 Recovery & Merkle Inheritance.",
    dl3_s1: "100% Zero-CDN · Offline Service Worker shell.",
    dl3_s2: "Live transactions on Stellar Protocol 30 Testnet.",
    dl3_s3: "Live contract: ",
    dl3_b1: "Launch Bell Wallet App →",
    res_h2: "Verification Resources & Open Ecosystem",
    r1_p: "Complete Protocol 30 Rust smart contract, Chrome Extension & Capacitor Mobile source.",
    r2_p: "Full report of 8/8 security findings (BW-01 → BW-08), 10K fuzz tests & live checks.",
    r3_p: "Reproducible signed Wasm build provenance verified via GitHub Actions + stellar-cli v30.",
    r4_p: "Hackathon solution overview, 3-minute demo script, and judge quick-verify links.",
    foot_tag: "Post-Quantum Consumer Smart Wallet on Stellar Protocol 30",
    ft_app: "Web App",
    ft_priv: "Privacy Policy",
    ext_idle: "Install the Extension then click \"Test Connect\" right here to open the live approval dialog.",
    ext_found: "✓ Bell Wallet Extension v{v} detected! Click \"Test Connect\" to open the approval dialog.",
    ext_missing: "Bell Wallet Extension not detected in this browser. Download the .zip, unzip → chrome://extensions → Load unpacked, then refresh!",
    ext_opening: "Opening Bell Wallet Extension Pre-Flight dialog…",
    ext_ok: "✓ CONNECTED:\n",
  },
};

const PREVIEWS = {
  vi: {
    standard: {
      badge: "STANDARD WALLET", badgeClass: "wd-badge std", bal: "35.00 XLM",
      usdFn: (p) => `≈ $${(35 * p).toFixed(2)} USD · Không giới hạn chi tiêu`,
      limLbl: "Chế độ ví phổ thông", limVal: "Không giới hạn", barW: "12%",
      rows: [["Trải nghiệm ban đầu", "Zero-Friction · Gửi ngay", "tag-ok"], ["Phí mạng (Passkey)", "Tùy chọn 0 XLM Gas", "tag-blue"], ["Nâng cấp Bảo mật", "1 chạm bật ML-DSA-44 →", "tag-blue"]],
      title: "Bắt đầu mượt mà như bất kỳ ví phổ thông nào",
      desc: "Không ép người dùng mới thiết lập khóa phức tạp. Tạo ví, nạp nhận bằng QR SEP-7, Swap trên Stellar DEX ngay lập tức — và bật khiên hậu lượng tử bất cứ lúc nào tài sản lớn lên.",
      cards: [
        ["INSTANT START", "Tạo ví trong 15 giây", "Hỗ trợ nạp XLM, USDC, EURC và quét QR SEP-7 offline."],
        ["ZERO FRICTION", "Không giới hạn rút/ngày", "Phù hợp tài khoản chi tiêu nhỏ, dùng hàng ngày."],
        ["DEX SWAP", "Đổi tài sản trong ví", "Đọc báo giá trực tiếp Stellar Horizon DEX kèm slippage guard 1%."],
        ["1-CLICK UPGRADE", "Sẵn sàng lên PQ Shield", "Bật bảo vệ hậu lượng tử ML-DSA-44 ngay trên cùng 1 địa chỉ ví."],
      ],
    },
    shield: {
      badge: "PQ SHIELD · ML-DSA", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `≈ $${(12450 * p).toFixed(2)} USD · Yield: 4,000 XLM`,
      limLbl: "Hạn mức chi tiêu hôm nay", limVal: "200 / 500 XLM", barW: "40%",
      rows: [["Passkey 0 Gas", "✓ Check-in ngầm", "tag-ok"], ["Trần gửi ví lạ", "≤ 50 XLM (Cap Guard)", "tag-blue"], ["Rút nhanh 100%", "2FA ~5s · Auto Yield", "tag-ok"]],
      title: "Khiên Hậu Lượng Tử ML-DSA-44 đang bảo vệ tài sản của bạn",
      desc: "Chi tiêu hằng ngày dưới hạn mức vẫn chạy mượt 0 gas bằng FaceID/TouchID. Mọi thay đổi giới hạn, thêm người tin cậy, rút vượt trần hay rút 100% tức thì đều yêu cầu chữ ký lượng tử NIST FIPS 204 xác thực ngay trên Soroban.",
      cards: [
        ["CAP-87 NATIVE", "Kháng máy tính lượng tử", "Xác thực ML-DSA-44 trực tiếp trên host function Protocol 30."],
        ["TRUSTED CONTACTS", "Danh bạ tin cậy on-chain", "Giới hạn riêng cho địa chỉ mới, bảo vệ trọn vẹn hạn mức ngày."],
        ["FAST FULL-EXIT", "Rút 100% trong 1 block", "Tự động kéo gốc từ Yield Adapter về trước khi quét toàn bộ tài sản."],
        ["PASSIVE INHERIT", "Kế thừa Merkle riêng tư", "Mỗi lần tiêu bằng Passkey tự gia hạn đồng hồ thừa kế 2 tuần → 1 năm."],
      ],
    },
    duress: {
      badge: "STANDARD (DECOY)", badgeClass: "wd-badge dur", bal: "12.50 XLM",
      usdFn: (p) => `≈ $${(12.5 * p).toFixed(2)} USD · Tài khoản thường`,
      limLbl: "Trạng thái ngầm on-chain", limVal: "DURESS_LOCKED ⛔", barW: "100%",
      rows: [["Giao diện hiển thị", "Ví mồi 12.50 XLM", "tag-blue"], ["Két thật & Rút nhanh", "⛔ Khóa chặt (BW-01)", "tag-red"], ["Watchdog 24/7", "🚨 CRITICAL_DURESS_ALARM", "tag-red"]],
      title: "Chế độ Duress PIN — Bảo vệ an toàn trong tình huống khẩn cấp",
      desc: "Khi nhập mã Duress PIN, ứng dụng mở ra ví mồi số dư nhỏ hoàn toàn tự nhiên, đồng thời kích hoạt khóa cứng duress_lock trên hợp đồng (chặn cả rút nhanh 100%) và bắn cảnh báo đỏ cho Watchdog.",
      cards: [
        ["SILENT DECOY", "Ví mồi tự nhiên 100%", "Hiển thị tài khoản thường 12.5 XLM, không phát sinh thông báo lỗi."],
        ["BW-01 HARD LOCK", "Chặn cả Instant Exit 2FA", "Không thể rút nhanh 100% chừng nào chưa mở khóa chính thức bằng ML-DSA-44."],
        ["24/7 WATCHDOG", "Cảnh báo Telegram / Webhook", "Gửi tín hiệu CRITICAL_DURESS_ALARM tới người thân hoặc nhóm bảo vệ."],
        ["2-OF-3 RECOVERY", "Khôi phục an toàn sau đó", "Dùng 2-of-3 Guardians hoặc Shamir NFC để xoay Owner mới khi đã an toàn."],
      ],
    },
  },
  en: {
    standard: {
      badge: "STANDARD WALLET", badgeClass: "wd-badge std", bal: "35.00 XLM",
      usdFn: (p) => `≈ $${(35 * p).toFixed(2)} USD · Unrestricted everyday mode`,
      limLbl: "Everyday Standard Mode", limVal: "No daily cap", barW: "12%",
      rows: [["Onboarding", "Zero-Friction · Ready now", "tag-ok"], ["Passkey Fees", "Optional 0 XLM Gas", "tag-blue"], ["Security Upgrade", "1-tap ML-DSA-44 Shield →", "tag-blue"]],
      title: "Start smoothly just like a regular everyday Stellar wallet",
      desc: "Zero complex setup forced upfront. Create a wallet, receive via offline SEP-7 QR, swap on Stellar DEX immediately — and toggle Post-Quantum Shield whenever your balance grows.",
      cards: [
        ["INSTANT START", "Ready in 15 seconds", "Hold XLM, USDC, EURC and scan offline SEP-7 QR codes."],
        ["ZERO FRICTION", "No daily withdrawal caps", "Ideal for everyday spending and testing Stellar dApps."],
        ["DEX SWAP", "Built-in Stellar DEX", "Live Stellar Horizon quotes with 1% slippage protection."],
        ["1-CLICK UPGRADE", "Upgrade in place", "Activate ML-DSA-44 Shield anytime on the exact same contract address."],
      ],
    },
    shield: {
      badge: "PQ SHIELD · ML-DSA", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `≈ $${(12450 * p).toFixed(2)} USD · Yield: 4,000 XLM`,
      limLbl: "Daily spending allowance", limVal: "200 / 500 XLM", barW: "40%",
      rows: [["Gasless Passkey", "✓ Passive Check-In", "tag-ok"], ["Unknown Address Cap", "≤ 50 XLM (Cap Guard)", "tag-blue"], ["Fast 100% Exit", "2FA ~5s · Auto Yield", "tag-ok"]],
      title: "NIST FIPS 204 ML-DSA-44 Shield is actively guarding your vault",
      desc: "Everyday spending inside your daily budget stays gasless via FaceID/TouchID. Any limit change, trusted contact update, over-cap withdrawal, or instant 100% sweep requires native Protocol 30 ML-DSA-44 verification.",
      cards: [
        ["CAP-87 NATIVE", "Post-Quantum resilient", "Native Soroban host verification for ML-DSA-44 signatures."],
        ["TRUSTED CONTACTS", "On-chain address book", "Caps transfers to unknown recipients while keeping trusted sends fast."],
        ["FAST FULL-EXIT", "100% sweep in 1 ledger", "Automatically recalls Yield Adapter principal before sweeping assets."],
        ["PASSIVE INHERIT", "Private Merkle drip", "Every Passkey spend silently refreshes your 2-week to 1-year timer."],
      ],
    },
    duress: {
      badge: "STANDARD (DECOY)", badgeClass: "wd-badge dur", bal: "12.50 XLM",
      usdFn: (p) => `≈ $${(12.5 * p).toFixed(2)} USD · Personal account`,
      limLbl: "Silent on-chain state", limVal: "DURESS_LOCKED ⛔", barW: "100%",
      rows: [["Visible Screen", "12.50 XLM Decoy Wallet", "tag-blue"], ["Real Vault & Fast Exit", "⛔ Hard Blocked (BW-01)", "tag-red"], ["24/7 Watchdog", "🚨 CRITICAL_DURESS_ALARM", "tag-red"]],
      title: "Duress PIN Mode — Real-world safety under physical pressure",
      desc: "Entering your secondary Duress PIN opens a natural low-balance Decoy UI while silently engaging duress_lock on-chain (blocking even Instant 100% Exit) and dispatching a red Watchdog alert.",
      cards: [
        ["SILENT DECOY", "Believable decoy balance", "Displays a clean 12.5 XLM Standard wallet with no suspicious warnings."],
        ["BW-01 HARD LOCK", "Blocks Instant 2FA Exit", "Zero funds can leave until explicitly unlocked with ML-DSA-44."],
        ["24/7 WATCHDOG", "Telegram / Webhook alert", "Triggers CRITICAL_DURESS_ALARM to trusted family or ops contacts."],
        ["2-OF-3 RECOVERY", "Safe post-incident recovery", "Use 2-of-3 Guardians or Shamir NFC to rotate Owner once safe."],
      ],
    },
  },
};

const CHECK_META = [
  { id: "CHECK 01 / 05", label: "CAP-87 FIPS 204\nML-DSA-44 ✓ pass" },
  { id: "CHECK 02 / 05", label: "CAP-51 WebAuthn\nsecp256r1 ✓ pass" },
  { id: "CHECK 03 / 05", label: "BW-01 Guard\nNot Frozen ✓ pass" },
  { id: "CHECK 04 / 05", label: "BW-07 Guard\nCap Check ✓ pass" },
  { id: "CHECK 05 / 05", label: "BW-02 Guard\n2-of-3 Quorum ✓ pass" },
];

const CODE_SNIPPETS = {
  vi: {
    connect: `// Kết nối Bell Wallet Chrome Extension từ bất kỳ dApp Stellar nào (SEP-43 + ML-DSA-44)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Hãy cài Bell Wallet Extension v2.2");

// 1. Yêu cầu kết nối (tự bật cửa sổ Pre-Flight Guard của Bell Wallet)
const account = await wallet.requestAccess();
console.log("Connected:", account.walletId, account.mode); // PQ_SHIELD

// 2. Ký thử thách xác thực hậu lượng tử (NIST FIPS 204 ML-DSA-44)
const pqProof = await wallet.signMessage("Login to MyStellarApp @ ledger #6433547");
console.log(pqProof.algorithm, pqProof.signatureHex.length / 2, "bytes");`,
    x402: `// AI Agent tự động thanh toán Paid API chuẩn HTTP 402 (x402) bằng Bell Wallet Sub-Card
const res1 = await fetch("https://bell.astroteam.site/api/x402/market-intel");
if (res1.status === 402) {
  const { payTo, amountStroops } = (await res1.json()).accepts[0];

  // Hợp đồng Soroban chỉ cho phép nếu payTo nằm trong Merchant Whitelist & dưới trần ngày!
  const payTxHash = await invokeSubcardPay(walletId, agentKp, payTo, amountStroops);

  // Gửi biên lai on-chain để mở khóa dữ liệu HTTP 200 (chống replay HTTP 409)
  const intel = await fetch("https://bell.astroteam.site/api/x402/market-intel", {
    headers: { "X-Payment-Tx": payTxHash },
  }).then((r) => r.json());
  console.log("Unlocked Oracle Intel:", intel.intelligence.oracle);
}`,
    cap46: `// Lõi xác thực hậu lượng tử Protocol 30 trong contracts/bell_wallet/src/lib.rs
fn verify_mldsa_action(env: &Env, action: u32, payload: &Bytes, sig: &Bytes) {
    require_not_frozen(env);               // BW-01: Chặn khi Panic / Duress Lock
    require_solo(env);                     // BW-02: Khóa đường tắt nếu bật 2-of-3
    let msg = build_domain_msg(env, action, nonce, payload);
    let ctx = Bytes::from_slice(env, b"bell-wallet-v2"); // BW-08: Tách khỏi Bell Vault
    env.crypto().ml_dsa_44_verify(&pk, &msg, sig, &ctx); // CAP-87 Native Host Function
}`,
  },
  en: {
    connect: `// Connect Bell Wallet Chrome Extension from any Stellar dApp (SEP-43 + ML-DSA-44)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Install Bell Wallet Extension v2.2 first");

// 1. Request access (triggers Bell Wallet Pre-Flight approval window)
const account = await wallet.requestAccess();
console.log("Connected:", account.walletId, account.mode); // PQ_SHIELD

// 2. Sign a Post-Quantum challenge (NIST FIPS 204 ML-DSA-44)
const pqProof = await wallet.signMessage("Login to MyStellarApp @ ledger #6433547");
console.log(pqProof.algorithm, pqProof.signatureHex.length / 2, "bytes");`,
    x402: `// Autonomous AI Agent settling HTTP 402 (x402) Paid API via Bell Wallet Sub-Card
const res1 = await fetch("https://bell.astroteam.site/api/x402/market-intel");
if (res1.status === 402) {
  const { payTo, amountStroops } = (await res1.json()).accepts[0];

  // Soroban enforces Merchant Whitelist + fixed-window cap on-chain!
  const payTxHash = await invokeSubcardPay(walletId, agentKp, payTo, amountStroops);

  // Present on-chain receipt to unlock HTTP 200 intelligence (HTTP 409 anti-replay)
  const intel = await fetch("https://bell.astroteam.site/api/x402/market-intel", {
    headers: { "X-Payment-Tx": payTxHash },
  }).then((r) => r.json());
  console.log("Unlocked Oracle Intel:", intel.intelligence.oracle);
}`,
    cap46: `// Protocol 30 Post-Quantum verification core in contracts/bell_wallet/src/lib.rs
fn verify_mldsa_action(env: &Env, action: u32, payload: &Bytes, sig: &Bytes) {
    require_not_frozen(env);               // BW-01: Blocks Panic / Duress Lock
    require_solo(env);                     // BW-02: Enforces 2-of-3 quorum when active
    let msg = build_domain_msg(env, action, nonce, payload);
    let ctx = Bytes::from_slice(env, b"bell-wallet-v2"); // BW-08: Distinct from Bell Vault
    env.crypto().ml_dsa_44_verify(&pk, &msg, sig, &ctx); // CAP-87 Native Host Function
}`,
  },
};

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.vi[key] || key;
}

function setQr(targetId, text) {
  const host = el(targetId);
  if (!host) return;
  const svgStr = renderQrSvg(text);
  const doc = new DOMParser().parseFromString(svgStr, "image/svg+xml");
  host.replaceChildren(document.importNode(doc.documentElement, true));
}

function updatePreviewMode(key) {
  currentPreview = key;
  const p = PREVIEWS[currentLang][key];
  if (!p) return;
  document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.preview === key));
  el("pv-badge").textContent = p.badge;
  el("pv-badge").className = p.badgeClass;
  el("pv-bal").textContent = p.bal;
  el("pv-usd").textContent = p.usdFn(liveOracleUsd);
  el("pv-lim-lbl").textContent = p.limLbl;
  el("pv-lim-val").textContent = p.limVal;
  el("pv-bar").style.width = p.barW;
  el("pv-title").textContent = p.title;
  el("pv-desc").textContent = p.desc;

  const rowsHost = el("pv-rows");
  rowsHost.replaceChildren();
  for (const [left, right, cls] of p.rows) {
    const d = document.createElement("div");
    d.className = "wd-row";
    const s = document.createElement("span"); s.textContent = left;
    const b = document.createElement("b"); b.className = cls; b.textContent = right;
    d.append(s, b);
    rowsHost.appendChild(d);
  }

  const cardsHost = el("pv-cards");
  cardsHost.replaceChildren();
  for (const [tag, heading, copy] of p.cards) {
    const c = document.createElement("div");
    c.className = "mini-spec";
    const sp = document.createElement("span"); sp.textContent = tag;
    const st = document.createElement("strong"); st.textContent = heading;
    const pa = document.createElement("p"); pa.textContent = copy;
    c.append(sp, st, pa);
    cardsHost.appendChild(c);
  }
}

function selectCheck(idx) {
  currentCheck = Number(idx);
  document.querySelectorAll(".ring-node").forEach((x) => x.classList.toggle("active", Number(x.dataset.idx) === currentCheck));
  document.querySelectorAll(".check-card").forEach((x) => x.classList.toggle("active", Number(x.dataset.idx) === currentCheck));
  if (el("ring-core-id")) el("ring-core-id").textContent = CHECK_META[currentCheck].id;
  if (el("ring-core-label")) el("ring-core-label").textContent = CHECK_META[currentCheck].label;
}

async function runLabCase(kind) {
  currentLabCase = kind;
  document.querySelectorAll(".attack-btn").forEach((b) => b.classList.toggle("active", b.dataset.attack === kind));
  const title = el("lab-title");
  const out = el("lab-out");
  const verdict = el("lab-verdict");
  const isEn = currentLang === "en";

  if (kind === "x402_unpaid") {
    title.textContent = "LIVE REQUEST · GET /api/x402/market-intel";
    out.textContent = isEn ? "Sending live request to /api/x402/market-intel…" : "Đang gửi request trực tiếp tới /api/x402/market-intel…";
    try {
      const r = await fetch("/api/x402/market-intel");
      const d = await r.json().catch(() => ({}));
      out.textContent = [`$ GET /api/x402/market-intel  (X-Payment-Tx: <none>)`, `← HTTP ${r.status} Payment Required`, "", JSON.stringify(d.accepts?.[0] || d, null, 2)].join("\n");
      verdict.textContent = isEn
        ? (r.status === 402 ? "✓ REFUSED (HTTP 402) — Paid API stays gated until Sub-Card settles on-chain!" : `Status ${r.status}`)
        : (r.status === 402 ? "✓ TỪ CHỐI (HTTP 402) — Paid API khóa chặt cho tới khi Sub-Card thanh toán on-chain!" : `Status ${r.status}`);
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "x402_replay") {
    const usedTx = "1b780163c042b7a35d756fdfdcd768f548dc1c16f3e0cdf34d9a9362dacdb82d";
    title.textContent = "LIVE CHECK · Reuse consumed x402 TX hash";
    out.textContent = isEn ? "Re-submitting consumed TX receipt…" : "Đang gửi lại biên lai giao dịch đã sử dụng…";
    try {
      const r = await fetch("/api/x402/market-intel", { headers: { "x-payment-tx": usedTx } });
      const d = await r.json().catch(() => ({}));
      out.textContent = [`$ GET /api/x402/market-intel`, `  X-Payment-Tx: ${usedTx}`, `← HTTP ${r.status} Conflict`, "", JSON.stringify(d, null, 2)].join("\n");
      verdict.textContent = isEn
        ? (r.status === 409 ? "✓ REFUSED (HTTP 409) — Live anti-replay guard rejected duplicate receipt!" : `Status ${r.status}`)
        : (r.status === 409 ? "✓ TỪ CHỐI (HTTP 409) — Bộ chặn phát lại (Anti-Replay) hoạt động trực tiếp!" : `Status ${r.status}`);
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "ssrf_webhook") {
    title.textContent = "LIVE CHECK · BW-03 Internal Webhook Rejection";
    out.textContent = isEn ? "Testing internal webhook URL validation…" : "Đang kiểm tra bộ lọc Webhook nội bộ trên Relayer…";
    try {
      const r = await fetch("/api/watchdog/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vaultId: WALLET_CONFIG.walletId, label: "lab-check", webhookUrl: "http://127.0.0.1:8788/api/health" }),
      });
      const d = await r.json().catch(() => ({}));
      out.textContent = [
        `$ POST /api/watchdog/register`,
        `  payload: { webhookUrl: "http://127.0.0.1:8788/api/health" }`,
        `← HTTP ${r.status} Bad Request`,
        "",
        JSON.stringify(d, null, 2),
        "",
        isEn ? `// Paired with redirect: "error" to reject private redirects.` : `// Kết hợp redirect: "error" để chặn chuyển hướng sang địa chỉ nội bộ.`,
      ].join("\n");
      verdict.textContent = isEn
        ? (r.status === 400 ? "✓ REFUSED (HTTP 400) — Internal webhook blocked at API gateway!" : `Status ${r.status}`)
        : (r.status === 400 ? "✓ TỪ CHỐI (HTTP 400) — Webhook nội bộ bị chặn ngay ở cổng API!" : `Status ${r.status}`);
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "duress_exit") {
    title.textContent = "ON-CHAIN PROOF · BW-01 Instant Exit under Duress Lock";
    out.textContent = (isEn ? [
      `// Contract: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Owner enables Duress Lock → TX 7e65773ea6b7…7ce1a0af5 [SUCCESS]`,
      `2. Attempt instant_exit_all(recipient, valid_mldsa44_sig):`,
      ``,
      `← Soroban VM Simulation: HostError: Error(Contract, #wallet_frozen)`,
      `← Status: REVERTED (0 stroops moved · 100% assets stay locked)`,
      `← Watchdog 24/7: CRITICAL_DURESS_ALARM dispatched`,
      ``,
      `// Only after explicit unfreeze_pq (TX 8b8c78a2…34ee5e9d9a)`,
      `// is instant 100% exit re-enabled.`,
    ] : [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Chủ ví bật Duress Lock → TX 7e65773ea6b7…7ce1a0af5 [SUCCESS]`,
      `2. Thử gọi instant_exit_all(recipient, valid_mldsa44_sig):`,
      ``,
      `← Soroban VM Simulation: HostError: Error(Contract, #wallet_frozen)`,
      `← Trạng thái: REVERTED (0 stroops rời ví · 100% tài sản được khóa chặt)`,
      `← Watchdog 24/7: Bắn cảnh báo CRITICAL_DURESS_ALARM`,
      ``,
      `// Chỉ sau khi mở khóa chính thức bằng unfreeze_pq (TX 8b8c78a2…34ee5e9d9a)`,
      `// lệnh rút nhanh 100% mới được phép thực thi.`,
    ]).join("\n");
    verdict.textContent = isEn
      ? "✓ REFUSED ON-CHAIN — Verified in Rust tests & live Protocol 30 Testnet!"
      : "✓ TỪ CHỐI ON-CHAIN — Đã kiểm chứng cả Rust Test & Testnet Live!";
    return;
  }

  if (kind === "phishing_cap") {
    title.textContent = "ON-CHAIN PROOF · BW-07 Unknown-Recipient & Merchant Cap";
    out.textContent = (isEn ? [
      `// Contract: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Daily limit 8 XLM · Unknown-recipient cap 2 XLM (TX 9151ba6d…59468531)`,
      `2. Attempt sending 3 XLM to an unlisted address:`,
      `← Soroban VM: REVERTED [untrusted_send_above_cap]`,
      ``,
      `3. Attempt AI Agent Sub-Card paying 0.5 XLM to an unapproved merchant:`,
      `← Soroban VM: REVERTED [subcard_unapproved_merchant]`,
      ``,
      `// Once added to Trusted Contacts (TX ef38ba06…29e5f581c),`,
      `// gasless Passkey spend (TX 60cb1737…c825421de6) succeeds immediately!`,
    ] : [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Hạn mức ngày 8 XLM · Trần ví lạ 2 XLM (TX 9151ba6d…59468531)`,
      `2. Thử gửi 3 XLM sang địa chỉ chưa nằm trong Trusted Contacts:`,
      `← Soroban VM: REVERTED [untrusted_send_above_cap]`,
      ``,
      `3. Thử dùng AI Agent Sub-Card trả 0.5 XLM cho Merchant ngoài Whitelist:`,
      `← Soroban VM: REVERTED [subcard_unapproved_merchant]`,
      ``,
      `// Sau khi thêm vào Danh bạ Tin cậy (TX ef38ba06…29e5f581c),`,
      `// chi tiêu Passkey 0 gas (TX 60cb1737…c825421de6) thông qua ngay lập tức!`,
    ]).join("\n");
    verdict.textContent = isEn
      ? "✓ REFUSED ON-CHAIN — Protects both personal transfers & AI Agent Sub-Cards!"
      : "✓ TỪ CHỐI ON-CHAIN — Bảo vệ đồng thời ví cá nhân & Thẻ phụ AI Agent!";
  }
}

function renderCode(tab) {
  activeCodeTab = tab;
  document.querySelectorAll(".ide-tab").forEach((n) => n.classList.toggle("active", n.dataset.code === tab));
  if (el("ide-code")) el("ide-code").textContent = CODE_SNIPPETS[currentLang][tab];
}

function updateExtensionIdleText() {
  const out = el("ext-demo-out");
  if (!out) return;
  if (window.bellWallet && window.bellWallet.isBellWallet) {
    out.textContent = t("ext_found").replace("{v}", window.bellWallet.version || "2.2.0");
    if (el("btn-test-ext-sign")) el("btn-test-ext-sign").disabled = false;
  } else {
    out.textContent = t("ext_idle");
  }
}

function applyLanguage(lang) {
  currentLang = lang === "en" ? "en" : "vi";
  try { localStorage.setItem(LANG_KEY, currentLang); } catch {}
  document.documentElement.lang = currentLang;
  document.title = t("page_title");
  document.querySelectorAll(".lang-btn").forEach((x) => x.classList.toggle("active", x.dataset.lang === currentLang));
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const val = t(node.dataset.i18n);
    if (val) node.textContent = val;
  });
  updatePreviewMode(currentPreview);
  selectCheck(currentCheck);
  renderCode(activeCodeTab);
  updateExtensionIdleText();
  runLabCase(currentLabCase);
}

async function hydrateTelemetry() {
  const cid = WALLET_CONFIG.walletId;
  const inline = el("live-contract-inline");
  if (inline && cid) {
    inline.href = `${EXPERT_BASE}/contract/${encodeURIComponent(cid)}`;
    inline.textContent = `${cid.slice(0, 6)}…${cid.slice(-4)} ↗`;
  }
  try {
    const h = await (await fetch("/api/health")).json();
    if (h.ok) {
      if (el("tel-ledger")) el("tel-ledger").textContent = `#${h.latestLedger}`;
      if (el("tel-sponsor")) el("tel-sponsor").textContent = `${Number(h.balanceXlm || 0).toLocaleString()} XLM`;
      if (el("tel-x402")) el("tel-x402").textContent = `20 TX · x402: ${h.x402PaidCalls || 0} paid`;
    }
  } catch {}
  try {
    const o = await (await fetch("/api/oracle/prices")).json();
    if (o.ok) {
      liveOracleUsd = Number(o.xlmUsd || 0.1205);
      if (el("tel-oracle")) el("tel-oracle").textContent = `$${o.xlmUsd} (${o.spreadBps} bps)`;
      if (el("tel-peg")) el("tel-peg").textContent = o.pegStatus;
      updatePreviewMode(currentPreview);
    }
  } catch {}
}

// Event bindings
document.querySelectorAll(".lang-btn").forEach((b) => b.addEventListener("click", () => applyLanguage(b.dataset.lang)));
document.querySelectorAll(".mode-btn").forEach((b) => b.addEventListener("click", () => updatePreviewMode(b.dataset.preview)));
document.querySelectorAll(".ring-node, .check-card").forEach((n) => n.addEventListener("click", () => selectCheck(n.dataset.idx)));
document.querySelectorAll(".attack-btn").forEach((b) => b.addEventListener("click", () => runLabCase(b.dataset.attack)));
el("btn-lab-rerun")?.addEventListener("click", () => runLabCase(currentLabCase));
document.querySelectorAll(".ide-tab").forEach((n) => n.addEventListener("click", () => renderCode(n.dataset.code)));

el("btn-copy-code")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(CODE_SNIPPETS[currentLang][activeCodeTab]);
    el("btn-copy-code").textContent = t("copied_code");
    setTimeout(() => { el("btn-copy-code").textContent = t("copy_code"); }, 1800);
  } catch {}
});

window.addEventListener("bellWallet#initialized", updateExtensionIdleText);
el("btn-test-ext")?.addEventListener("click", async () => {
  const out = el("ext-demo-out");
  if (!window.bellWallet?.isBellWallet) { out.textContent = t("ext_missing"); return; }
  try {
    out.textContent = t("ext_opening");
    const res = await window.bellWallet.requestAccess();
    out.textContent = t("ext_ok") + JSON.stringify(res, null, 2);
    if (el("btn-test-ext-sign")) el("btn-test-ext-sign").disabled = false;
  } catch (e) { out.textContent = `✗ ${e.message || e}`; }
});
el("btn-test-ext-sign")?.addEventListener("click", async () => {
  if (!window.bellWallet) return;
  try {
    const sig = await window.bellWallet.signMessage(`Bell Wallet Auth @ ${new Date().toISOString()}`);
    el("ext-demo-out").textContent = `✓ ${sig.algorithm} (${(sig.signatureHex || "").length / 2} B): ${String(sig.signatureHex || "").slice(0, 44)}…`;
  } catch (e) { el("ext-demo-out").textContent = `✗ ${e.message || e}`; }
});

// Boot
setQr("mobile-qr", "https://bell.astroteam.site/wallet/app/");
applyLanguage(currentLang);
hydrateTelemetry();
