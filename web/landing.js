import { WALLET_CONFIG } from "./config.js?v=3.1.0";
import { renderQrSvg } from "./crypto-ux.js?v=3.1.0";

const el = (id) => document.getElementById(id);
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const LANG_KEY = "bell_wallet_lang";

let currentLang = (localStorage.getItem(LANG_KEY) === "vi") ? "vi" : "en";
let currentPreview = "shield";
let currentCheck = 0;
let currentLabCase = "x402_unpaid";
let activeCodeTab = "connect";
let liveOracleUsd = 0.1205;

const I18N = {
  vi: {
    page_title: "Bell Wallet — Ví Stellar mượt như tiền mặt, vững trước kỷ nguyên lượng tử",
    nav_feat: "Tính năng",
    nav_sec: "Bảo mật",
    nav_dev: "Nhà phát triển",
    nav_dl: "Tải về",
    nav_cta: "Mở App",
    hero_kicker: "Xây dựng trên Stellar Protocol 30 · Mã nguồn mở · Tự quản hoàn toàn",
    hero_h1_a: "Ví Stellar của bạn,",
    hero_h1_b: "vững trước kỷ nguyên lượng tử.",
    hero_sub: "Chi tiêu nhẹ nhàng mỗi ngày bằng Passkey 0 gas — và bật khiên hậu lượng tử, hạn mức ngày cùng chế độ kế thừa chỉ với một chạm.",
    cta_ext: "Thêm vào Chrome",
    cta_web: "Mở Web App",
    tel_1: "Block Testnet mới nhất",
    tel_2: "Oracle XLM / USDC",
    tel_3: "Quỹ Tài trợ Gas",
    tel_4: "Xác thực On-Chain",
    stage_title: "Một tài khoản thông minh, ba chế độ bảo vệ",
    mode_1: "Ví Thường",
    mode_2: "Khiên Lượng Tử",
    mode_3: "Duress Ví Mồi",
    feat_tag: "VÍ THÔNG MINH TẤT CẢ TRONG MỘT",
    feat_h2: "Nhanh như ví thường, chắc như két sắt.",
    feat_lead: "Thiết kế để bạn không cần ghi nhớ seed phrase, nhưng đủ sâu để bảo vệ tài sản dài hạn nhiều thập kỷ.",
    b1_h3: "Hạn mức ngày & Danh bạ tin cậy",
    b1_p: "Chi tiêu 0 gas bằng Passkey trong ngân sách mỗi ngày. Địa chỉ tin cậy dùng trọn hạn mức; địa chỉ lạ tự động bị khóa ở trần an toàn.",
    b1_u1: "2.00 XLM → Địa chỉ tin cậy",
    b1_t1: "0 Gas · Passkey",
    b1_u2: "5.00 XLM → Địa chỉ lạ",
    b1_t2: "Chặn · Vượt trần 2 XLM",
    b1_u3: "Gia hạn kế thừa ngầm",
    b1_t3: "Tự cộng +90 ngày",
    b2_h3: "Rút nhanh 100% trong 5 giây",
    b2_p: "Không bao giờ bị kẹt tiền. Quét sạch toàn bộ tài sản trong 1 block bằng 2FA — tự động thu hồi gốc Yield trước khi chuyển.",
    b2_u1: "Lộ trình A · 2FA tức thì",
    b2_t1: "~5 giây · 100%",
    b2_u2: "Lộ trình B · Cooldown + Watchdog",
    b2_t2: "Không cần khóa lạnh",
    b2_u3: "Tự thu hồi Yield Adapter",
    b2_t3: "Trước khi rút",
    b3_h3: "Thẻ phụ Gia đình & AI Agent",
    b3_p: "Cấp thẻ ngân sách riêng cho người thân hoặc AI Agent x402 có danh sách merchant được duyệt và tắt 1 chạm.",
    b3_u2: "Merchant ngoài danh sách",
    b4_h3: "Đổi tài sản trên Stellar DEX",
    b4_p: "Swap XLM, USDC và EURC từ thanh khoản Horizon trực tiếp với bảo vệ trượt giá 1% và Peg Guard.",
    b5_h3: "Duress PIN & Kế thừa an toàn",
    b5_p: "Nhập PIN phụ mở ví mồi 12.5 XLM và khóa cứng két thật. Mất máy vẫn khôi phục qua 2-of-3 Guardians hoặc NFC Shamir.",
    b5_u1: "Khi bật Duress PIN",
    b5_t1: "Khóa chặt két",
    chk_tag: "KIẾN TRÚC PROTOCOL 30",
    chk_h2: "5 lớp kiểm duyệt, trong một giao dịch.",
    chk_lead: "Mọi thao tác được bảo vệ đều đi qua đủ 5 chốt mật mã ngay trong hợp đồng Soroban. Chỉ cần 1 chốt không đạt, không có tiền nào rời ví.",
    c1_t: "01 · Chữ ký Hậu Lượng Tử (CAP-87)",
    c1_d: "Ngữ cảnh tách biệt ràng buộc mạng, mã hợp đồng, hành động và nonce chống phát lại xuyên chuỗi.",
    c2_t: "02 · Xác thực WebAuthn Passkey (CAP-51)",
    c2_d: "Kiểm tra khung JSON, bắt buộc cờ hiện diện người dùng (UP) và từ chối tuyệt đối yêu cầu xuyên miền.",
    c3_t: "03 · Khóa khẩn & Chốt Duress",
    c3_d: "Chặn toàn bộ dòng tiền — kể cả Rút nhanh 100% — cho tới khi mở khóa chính thức bằng ML-DSA-44.",
    c4_t: "04 · Trần địa chỉ lạ & Cửa sổ hạn mức",
    c4_d: "Tách biệt sổ tin cậy với địa chỉ mới, dùng chu kỳ hạn mức cố định không thể đặt lại bằng check-in.",
    c5_t: "05 · Quorum 2-of-3 & Tự thu hồi Yield",
    c5_d: "Khóa mọi đường tắt 1 chữ ký khi bật Guardians và tự kéo vốn Yield về trước khi quét 100%.",
    lab_tag: "PHÒNG THỬ NGHIỆM TRỰC TIẾP",
    lab_h2: "Tự tay kiểm chứng các chốt bảo mật.",
    lab_lead: "Gửi yêu cầu thật tới Relayer đang chạy hoặc xem bằng chứng REVERT đã xác minh trên Stellar Protocol 30 Testnet.",
    a1_t: "Gọi Paid API x402 chưa thanh toán",
    a1_s: "Gửi GET /api/x402/market-intel thật không kèm biên lai",
    a2_t: "Dùng lại biên lai TX đã xác thực",
    a2_s: "Gửi lại mã giao dịch đã tiêu thụ 1b780163…db82d",
    a3_t: "Chặn URL Webhook nội bộ",
    a3_s: "Gửi POST /api/watchdog/register với địa chỉ 127.0.0.1",
    a4_t: "Rút nhanh 100% khi đang Duress Lock",
    a4_s: "Bằng chứng từ chối on-chain trên Soroban Protocol 30",
    a5_t: "Vượt trần ví lạ & Merchant ngoài danh sách",
    a5_s: "Bằng chứng hợp đồng chặn cả gửi thường lẫn thẻ phụ AI",
    lab_rerun: "Chạy lại",
    lab_audit: "Xem Audit Report ↗",
    p1_t: "Mã nguồn mở & SEP-55",
    p1_p: "Mỗi bản Wasm phát hành đều có chữ ký chứng thực nguồn build trên GitHub Actions.",
    p2_t: "Tự quản tuyệt đối",
    p2_p: "Khóa mã hóa cục bộ bằng Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM.",
    p3_t: "Duyệt giao dịch rõ ràng",
    p3_p: "Pre-Flight Guard hiển thị rõ độ tin cậy người nhận, hạn mức và tên miền trước khi ký.",
    p4_t: "Khôi phục kháng lượng tử",
    p4_p: "Chia mảnh khôi phục Shamir 2-of-3 lên thẻ NFC offline kết hợp bảo vệ Duress PIN.",
    dev_tag: "DÀNH CHO NHÀ PHÁT TRIỂN",
    dev_h2: "Tích hợp ví & thanh toán x402 trong vài dòng code.",
    dev_lead: "Extension cung cấp window.bellWallet kèm shim tương thích Freighter để mọi dApp Stellar ký Ed25519 hoặc chứng thực hậu lượng tử ML-DSA-44 dễ dàng.",
    copy_code: "Copy Code",
    copied_code: "Đã Copy",
    try_vault: "Bell Vault Pro ↗",
    dl_tag: "CÀI ĐẶT BELL WALLET",
    dl_h2: "Tải xuống để bắt đầu.",
    dl_lead: "Di chuyển mượt mà giữa Chrome Extension, điện thoại và Web App chỉ bằng một file backup mã hóa .bellkey.json.",
    dl1_p: "Khởi tạo 4 bước, xác thực Mobile Passkey qua điện thoại, DEX Swap trực tiếp trên Horizon và kết nối dApp (MV3 v3.3).",
    dl1_guide_t: "Hướng dẫn cài nhanh (3 bước)",
    dl1_s1: "Tải file bell-wallet-extension-v3.3.0-cws.zip và giải nén.",
    dl1_s2: "Mở chrome://extensions và bật Developer mode.",
    dl1_s3: "Bấm Load unpacked rồi chọn thư mục vừa giải nén.",
    dl1_b1: "Tải bản v3.3.0 (.zip)",
    dl1_b2: "Kết nối thử",
    dl1_b3: "Ký ML-DSA-44",
    dl2_p: "Bản Android APK & Play Bundle hỗ trợ quét QR SEP-7, rung Haptic, thẻ NFC Shamir và Web App PWA chạy offline.",
    dl2_qrt: "Quét mở trên iPhone / Android",
    dl2_qrp: "Mở Web App Offline và thêm vào màn hình chính.",
    dl2_b1: "Đã ký · 3.5 MB",
    dl3_b1: "Mở Web Studio →",
    faq_h: "Câu hỏi nhanh",
    faq1_q: "Tôi có bắt buộc phải bật Khiên Hậu Lượng Tử ngay không?",
    faq1_a: "Không. Bạn có thể dùng chế độ Ví Thường như mọi ví Stellar phổ thông và bật ML-DSA-44 bất cứ lúc nào trên cùng một địa chỉ hợp đồng.",
    faq2_q: "Nếu cần rút gấp 100% tài sản thì sao?",
    faq2_a: "Dùng Lộ trình A (2FA tức thì gồm Passkey + ML-DSA-44) để rút 100% trong ~5 giây, hoặc Lộ trình B (chờ Cooldown có Watchdog giám sát) nếu không mang khóa lạnh.",
    faq3_q: "Khóa ví của tôi được lưu an toàn như thế nào?",
    faq3_a: "Khóa không bao giờ rời thiết bị. Mọi khóa được mã hóa cục bộ bằng Memory-Hard 4MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM và sao lưu qua file .bellkey.json.",
    res_h2: "Tài liệu kiểm chứng",
    r1_p: "Toàn bộ mã nguồn hợp đồng Rust Protocol 30, Extension & Mobile",
    r2_p: "8/8 chốt bảo mật (BW-01 → BW-08) & 10.000 ca fuzzing",
    r3_p: "Chữ ký chứng thực Wasm tái lập tự động qua GitHub Actions",
    r4_p: "Kiểm tra trực tiếp hợp đồng Bell Wallet trên Stellar Expert",
    foot_tag: "Ví thông minh tự quản trên Stellar Protocol 30",
    ft_app: "Web App",
    ft_priv: "Quyền riêng tư",
    ext_idle: "Cài Extension rồi bấm \"Kết nối thử\" để mở hộp thoại duyệt trực tiếp.",
    ext_found: "Đã phát hiện Bell Wallet Extension v{v}. Bấm \"Kết nối thử\" để kiểm tra kết nối dApp.",
    ext_missing: "Chưa phát hiện Extension trên trình duyệt này. Hãy tải file .zip, giải nén và cài qua Load unpacked rồi tải lại trang.",
    ext_opening: "Đang mở hộp thoại duyệt trên Bell Wallet Extension…",
    ext_ok: "ĐÃ KẾT NỐI:\n",
  },
  en: {
    page_title: "Bell Wallet — Your Stellar wallet, built for the quantum era.",
    nav_feat: "Features",
    nav_sec: "Security",
    nav_dev: "Developers",
    nav_dl: "Download",
    nav_cta: "Open App",
    hero_kicker: "Built on Stellar Protocol 30 · Open Source · Non-Custodial",
    hero_h1_a: "Your Stellar wallet,",
    hero_h1_b: "built for the quantum era.",
    hero_sub: "Spend effortlessly every day with Passkeys and zero gas — and turn on post-quantum vault protection, daily limits, and inheritance in one tap.",
    cta_ext: "Add to Chrome",
    cta_web: "Open Web App",
    tel_1: "Latest Testnet Ledger",
    tel_2: "XLM / USDC Oracle",
    tel_3: "Gas Sponsor Pool",
    tel_4: "On-Chain Verification",
    stage_title: "One smart account, three security modes",
    mode_1: "Standard",
    mode_2: "Quantum Shield",
    mode_3: "Duress Decoy",
    feat_tag: "ALL-IN-ONE SMART WALLET",
    feat_h2: "Everyday speed, vault-grade control.",
    feat_lead: "Designed so you never memorize a seed phrase, yet engineered to keep long-term savings safe for decades.",
    b1_h3: "Daily limits & Trusted Contacts",
    b1_p: "Send gaslessly with Passkeys inside your daily budget. Known contacts use your full allowance; unfamiliar addresses stay capped automatically.",
    b1_u1: "2.00 XLM → Trusted Contact",
    b1_t1: "0 Gas · Passkey",
    b1_u2: "5.00 XLM → Unknown Address",
    b1_t2: "Blocked · Over 2 XLM cap",
    b1_u3: "Passive Inheritance Check-In",
    b1_t3: "Auto-extended +90d",
    b2_h3: "100% Fast Exit in 5 seconds",
    b2_p: "Never feel locked in. Sweep every token in a single ledger with 2FA — automatically unwinding deployed Yield first.",
    b2_u1: "Path A · Instant 2FA",
    b2_t1: "~5s · 100% sweep",
    b2_u2: "Path B · Cooldown + Watchdog",
    b2_t2: "No cold key needed",
    b2_u3: "Auto-Yield Unwind",
    b2_t3: "Before sweep",
    b3_h3: "AI Agent & Family Sub-Cards",
    b3_p: "Issue budgeted cards for family or x402 AI agents with merchant whitelists and a 1-tap kill-switch.",
    b3_u2: "Unapproved merchant",
    b4_h3: "Built-in Stellar DEX Swap",
    b4_p: "Swap XLM, USDC, and EURC using live Horizon liquidity with 1% slippage protection and Peg Guard.",
    b5_h3: "Duress PIN & Inheritance",
    b5_p: "A secondary PIN opens a believable decoy wallet while silently freezing the vault. Recover via 2-of-3 Guardians or NFC Shamir.",
    b5_u1: "Under Duress PIN",
    b5_t1: "Vault locked",
    chk_tag: "PROTOCOL 30 ARCHITECTURE",
    chk_h2: "Five checks, one transaction.",
    chk_lead: "Every protected action passes through all five on-chain gates inside the Soroban contract. If any single check fails, nothing moves.",
    c1_t: "01 · Post-Quantum Signature (CAP-87)",
    c1_d: "Domain-separated context binding network, contract ID, action, and nonce against cross-chain replay.",
    c2_t: "02 · WebAuthn Passkey Guard (CAP-51)",
    c2_d: "Verifies JSON framing, enforces User Present (UP), and strictly rejects cross-origin payloads.",
    c3_t: "03 · Emergency Freeze & Duress Lock",
    c3_d: "Blocks all outflows — including 100% Fast Exit — until explicitly unlocked with ML-DSA-44.",
    c4_t: "04 · Unknown-Address & Budget Cap",
    c4_d: "Separates trusted contacts from unknown addresses using fixed budget windows that check-ins cannot reset.",
    c5_t: "05 · 2-of-3 Quorum & Yield Unwind",
    c5_d: "Disables single-key shortcuts when Guardians are active and auto-recalls Yield principal before sweeping.",
    lab_tag: "LIVE VERIFICATION LAB",
    lab_h2: "Go ahead, test the gates.",
    lab_lead: "Run a live request against our production Relayer or inspect verified Protocol 30 Testnet rejection proofs.",
    a1_t: "Unpaid x402 API request",
    a1_s: "Live GET /api/x402/market-intel without receipt",
    a2_t: "Replayed TX receipt",
    a2_s: "Re-submitting consumed hash 1b780163…db82d",
    a3_t: "Internal / private webhook URL",
    a3_s: "Live POST /api/watchdog/register with 127.0.0.1",
    a4_t: "Instant 100% Exit while Duress Locked",
    a4_s: "Verified Soroban Protocol 30 on-chain revert",
    a5_t: "Unknown-recipient & rogue AI merchant",
    a5_s: "Verified cap & whitelist enforcement on-chain",
    lab_rerun: "Run again",
    lab_audit: "Read Audit Report ↗",
    p1_t: "Open Source & SEP-55 Verified",
    p1_p: "Every Wasm release carries signed GitHub Actions build provenance attestation.",
    p2_t: "Non-Custodial by Construction",
    p2_p: "Keys stay encrypted locally with Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM.",
    p3_t: "Clear Pre-Flight Signing",
    p3_p: "Inspect recipient trust, daily cap impact, and requesting origin before signing.",
    p4_t: "Quantum-Safe Recovery",
    p4_p: "Split recovery shares into 2-of-3 offline NFC cards with Duress PIN defense.",
    dev_tag: "FOR STELLAR DEVELOPERS",
    dev_h2: "Drop-in wallet & x402 integration.",
    dev_lead: "Bell Wallet injects window.bellWallet alongside a non-clobbering Freighter shim so any Stellar dApp can sign Ed25519 transactions or ML-DSA-44 proofs in a few lines.",
    copy_code: "Copy Code",
    copied_code: "Copied",
    try_vault: "Bell Vault Pro ↗",
    dl_tag: "GET BELL WALLET",
    dl_h2: "Download to get started.",
    dl_lead: "Move seamlessly across browser extension, mobile, and web with one encrypted .bellkey.json backup.",
    dl1_p: "Guided onboarding, Mobile Phone Passkey QR, live Horizon DEX swap, multi-account switcher & dApp connector (MV3 v3.3).",
    dl1_guide_t: "How to load unpacked (3 steps)",
    dl1_s1: "Download bell-wallet-extension-v3.3.0-cws.zip and unzip it.",
    dl1_s2: "Open chrome://extensions and turn on Developer mode.",
    dl1_s3: "Click Load unpacked and select the extracted folder.",
    dl1_b1: "Download v3.3.0 (.zip)",
    dl1_b2: "Test Connect",
    dl1_b3: "Sign ML-DSA-44",
    dl2_p: "Native Android APK & Play Bundle with SEP-7 QR camera, Haptics, NFC Shamir, plus instant Offline Web PWA.",
    dl2_qrt: "Scan on iPhone / Android",
    dl2_qrp: "Open the Offline PWA & Add to Home Screen.",
    dl2_b1: "Signed · 3.5 MB",
    dl3_b1: "Launch Studio →",
    faq_h: "Quick answers",
    faq1_q: "Do I need to enable Post-Quantum Shield right away?",
    faq1_a: "No. Start in Standard Mode like any regular Stellar wallet and turn on ML-DSA-44 protection whenever your balance grows, using the exact same contract address.",
    faq2_q: "What if I need to withdraw 100% of my funds immediately?",
    faq2_a: "Use Path A (Instant 2FA with Passkey + ML-DSA-44) to sweep 100% in ~5 seconds, or Path B (timelocked Cooldown + Watchdog alert) if your cold key is offline.",
    faq3_q: "How is my key stored locally?",
    faq3_a: "Your key never leaves your device. It is encrypted locally using Memory-Hard 4MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM, and portable via .bellkey.json.",
    res_h2: "Verified Resources",
    r1_p: "Rust Protocol 30 contract, Extension & Mobile source",
    r2_p: "8/8 hardened gates (BW-01 → BW-08) & 10K fuzz tests",
    r3_p: "Signed reproducible Wasm build attestation",
    r4_p: "Inspect Bell Wallet smart account on Stellar Expert",
    foot_tag: "Non-custodial smart wallet on Stellar Protocol 30",
    ft_app: "Web App",
    ft_priv: "Privacy",
    ext_idle: "Install the Extension, then click \"Test Connect\" to trigger the live approval dialog.",
    ext_found: "Bell Wallet Extension v{v} detected. Click \"Test Connect\" to test dApp signing.",
    ext_missing: "Extension not detected in this browser. Download the .zip, unzip and load unpacked via chrome://extensions, then refresh.",
    ext_opening: "Opening Bell Wallet approval dialog…",
    ext_ok: "CONNECTED:\n",
  },
};

const PREVIEWS = {
  vi: {
    standard: {
      badge: "STANDARD", badgeClass: "wd-badge std", bal: "35.00 XLM",
      usdFn: (p) => `$${(35 * p).toFixed(2)} USD · Không giới hạn ngày`,
      limLbl: "Chế độ ví phổ thông", limVal: "Không giới hạn", barW: "14%",
      rows: [["Khởi tạo nhanh", "Sẵn sàng sau 15 giây", "tag-ok"], ["Phí mạng Passkey", "Tùy chọn 0 XLM Gas", "tag-blue"], ["Nâng cấp bảo vệ", "1 chạm bật Khiên PQ", "tag-blue"]],
      title: "Bắt đầu gọn nhẹ như ví Stellar thông thường",
      desc: "Không ép người dùng mới cấu hình phức tạp. Tạo ví, nhận QR SEP-7, Swap trên Stellar DEX ngay lập tức — và bật Khiên Hậu Lượng Tử bất cứ khi nào tài sản lớn lên.",
      cards: [
        ["KHỞI TẠO NHANH", "Sẵn sàng trong 15 giây", "Giữ XLM, USDC, EURC và quét QR SEP-7 offline."],
        ["LINH HOẠT", "Không giới hạn chi tiêu", "Phù hợp tài khoản chi tiêu nhỏ hằng ngày."],
        ["DEX SWAP", "Đổi tài sản trong ví", "Báo giá trực tiếp Horizon DEX kèm chống trượt giá 1%."],
        ["NÂNG CẤP 1 CHẠM", "Giữ nguyên địa chỉ ví", "Kích hoạt ML-DSA-44 ngay trên cùng một hợp đồng."],
      ],
    },
    shield: {
      badge: "PQ SHIELD", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `$${(12450 * p).toFixed(2)} USD · Yield: 4,000 XLM`,
      limLbl: "Hạn mức chi tiêu hôm nay", limVal: "200 / 500 XLM", barW: "40%",
      rows: [["Passkey 0 Gas", "Gia hạn kế thừa ngầm", "tag-ok"], ["Trần địa chỉ lạ", "Tối đa 50 XLM", "tag-blue"], ["Rút nhanh 100%", "2FA ~5s · Tự kéo Yield", "tag-ok"]],
      title: "Khiên Hậu Lượng Tử đang bảo vệ tài sản của bạn",
      desc: "Chi tiêu hằng ngày dưới hạn mức vẫn chạy mượt 0 gas bằng Face ID / Touch ID. Mọi thay đổi giới hạn, rút vượt trần hay rút nhanh 100% đều yêu cầu xác thực ML-DSA-44 trên Soroban.",
      cards: [
        ["CAP-87 NATIVE", "Kháng máy tính lượng tử", "Xác thực ML-DSA-44 trực tiếp trên host function Protocol 30."],
        ["SỔ TIN CẬY", "Chặn nhầm địa chỉ lạ", "Giới hạn riêng địa chỉ mới trong khi giữ gửi quen nhanh gọn."],
        ["RÚT NHANH 100%", "Quét sạch trong 1 block", "Tự động thu hồi gốc từ Yield Adapter trước khi chuyển."],
        ["KẾ THỪA NGẦM", "Không lộ danh sách thừa kế", "Mỗi lần chi tiêu bằng Passkey tự gia hạn chu kỳ thừa kế."],
      ],
    },
    duress: {
      badge: "DECOY ACTIVE", badgeClass: "wd-badge dur", bal: "12.50 XLM",
      usdFn: (p) => `$${(12.5 * p).toFixed(2)} USD · Tài khoản cá nhân`,
      limLbl: "Trạng thái ngầm on-chain", limVal: "DURESS LOCKED", barW: "100%",
      rows: [["Màn hình hiển thị", "Ví mồi 12.50 XLM", "tag-blue"], ["Két thật & Rút nhanh", "Đã khóa cứng (BW-01)", "tag-red"], ["Watchdog 24/7", "Cảnh báo khẩn đã gửi", "tag-red"]],
      title: "Chế độ Duress PIN — An toàn trong tình huống bị ép buộc",
      desc: "Nhập mã PIN phụ mở ra ví mồi số dư nhỏ hoàn toàn tự nhiên, đồng thời khóa cứng hợp đồng on-chain (chặn cả rút nhanh 100%) và gửi cảnh báo cho Watchdog.",
      cards: [
        ["VÍ MỒI TỰ NHIÊN", "Hiển thị 12.5 XLM sạch", "Không xuất hiện cảnh báo lỗi gây nghi ngờ trên màn hình."],
        ["KHÓA CỨNG BW-01", "Chặn cả Rút nhanh 2FA", "Không thể rút tiền thật cho tới khi mở khóa bằng ML-DSA-44."],
        ["WATCHDOG 24/7", "Báo động Telegram / Webhook", "Gửi cảnh báo khẩn tới người thân hoặc kênh giám sát."],
        ["KHÔI PHỤC 2-OF-3", "Xoay chủ ví khi đã an toàn", "Dùng 2-of-3 Guardians hoặc thẻ Shamir NFC để lấy lại quyền."],
      ],
    },
  },
  en: {
    standard: {
      badge: "STANDARD", badgeClass: "wd-badge std", bal: "35.00 XLM",
      usdFn: (p) => `$${(35 * p).toFixed(2)} USD · Everyday mode`,
      limLbl: "Everyday Standard Mode", limVal: "Unrestricted", barW: "14%",
      rows: [["Onboarding", "Ready in 15 seconds", "tag-ok"], ["Passkey Fees", "Optional 0 XLM Gas", "tag-blue"], ["Vault Upgrade", "1-tap ML-DSA-44 Shield", "tag-blue"]],
      title: "Start effortlessly like a regular Stellar wallet",
      desc: "Zero complex setup upfront. Create a wallet, receive via offline SEP-7 QR, swap on Stellar DEX immediately — and toggle Post-Quantum Shield whenever your balance grows.",
      cards: [
        ["INSTANT START", "Ready in 15 seconds", "Hold XLM, USDC, EURC and scan offline SEP-7 QR codes."],
        ["ZERO FRICTION", "No daily caps", "Ideal for everyday spending and exploring Stellar dApps."],
        ["DEX SWAP", "Built-in Stellar DEX", "Live Horizon quotes with 1% slippage protection."],
        ["1-TAP UPGRADE", "Same contract address", "Activate ML-DSA-44 Shield in place without migrating funds."],
      ],
    },
    shield: {
      badge: "PQ SHIELD", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `$${(12450 * p).toFixed(2)} USD · Yield: 4,000 XLM`,
      limLbl: "Daily spending allowance", limVal: "200 / 500 XLM", barW: "40%",
      rows: [["Gasless Passkey", "Passive Check-In", "tag-ok"], ["Unknown Address Cap", "Up to 50 XLM", "tag-blue"], ["Fast 100% Exit", "2FA ~5s · Auto Yield", "tag-ok"]],
      title: "Post-quantum protection active on your vault",
      desc: "Everyday spending inside your daily budget stays gasless via Face ID / Touch ID. Any cap change, over-budget withdrawal, or instant 100% sweep requires ML-DSA-44 verification on Soroban.",
      cards: [
        ["CAP-87 NATIVE", "Post-quantum resilient", "Native Soroban verification for NIST FIPS 204 ML-DSA-44."],
        ["TRUSTED CONTACTS", "On-chain address book", "Caps unknown recipients while keeping trusted sends fast."],
        ["FAST FULL-EXIT", "100% sweep in 1 ledger", "Automatically recalls Yield principal before sweeping."],
        ["PASSIVE INHERIT", "Private Merkle drip", "Every Passkey spend silently refreshes your inactivity timer."],
      ],
    },
    duress: {
      badge: "DECOY ACTIVE", badgeClass: "wd-badge dur", bal: "12.50 XLM",
      usdFn: (p) => `$${(12.5 * p).toFixed(2)} USD · Personal account`,
      limLbl: "Silent on-chain state", limVal: "DURESS LOCKED", barW: "100%",
      rows: [["Visible Screen", "12.50 XLM Decoy", "tag-blue"], ["Real Vault & Exit", "Hard Blocked (BW-01)", "tag-red"], ["24/7 Watchdog", "Critical alert sent", "tag-red"]],
      title: "Duress PIN — Real-world safety under coercion",
      desc: "Entering your secondary PIN reveals a natural low-balance decoy wallet while silently engaging duress_lock on-chain (blocking even Instant 100% Exit) and alerting Watchdog.",
      cards: [
        ["SILENT DECOY", "Believable 12.5 XLM view", "Displays a clean Standard wallet with zero suspicious warnings."],
        ["BW-01 HARD LOCK", "Blocks Instant 2FA Exit", "Zero funds can leave until explicitly unfrozen with ML-DSA-44."],
        ["24/7 WATCHDOG", "Telegram / Webhook alert", "Dispatches a silent critical alert to trusted contacts."],
        ["2-OF-3 RECOVERY", "Recover once safe", "Use 2-of-3 Guardians or NFC Shamir cards to rotate Owner."],
      ],
    },
  },
};

const CHECK_META = [
  { id: "CHECK 01 / 05", label: "CAP-87 FIPS 204\nML-DSA-44 · PASS" },
  { id: "CHECK 02 / 05", label: "CAP-51 WebAuthn\nsecp256r1 · PASS" },
  { id: "CHECK 03 / 05", label: "BW-01 Guard\nNot Frozen · PASS" },
  { id: "CHECK 04 / 05", label: "BW-07 Guard\nCap Check · PASS" },
  { id: "CHECK 05 / 05", label: "BW-02 Guard\n2-of-3 Quorum · PASS" },
];

const CODE_SNIPPETS = {
  vi: {
    connect: `// Kết nối Bell Wallet Chrome Extension từ mọi dApp Stellar (SEP-43 + ML-DSA-44)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Cài Bell Wallet Extension v3.1 trước");

// 1. Yêu cầu kết nối (mở hộp thoại Pre-Flight Guard của Bell Wallet)
const account = await wallet.requestAccess();
console.log("Connected:", account.walletId, account.mode); // PQ_SHIELD

// 2. Ký thử thách hậu lượng tử (NIST FIPS 204 ML-DSA-44)
const pqProof = await wallet.signMessage("Login to MyStellarApp @ ledger #6444620");
console.log(pqProof.algorithm, pqProof.signatureHex.length / 2, "bytes");`,
    x402: `// AI Agent tự thanh toán Paid API HTTP 402 (x402) bằng Bell Wallet Sub-Card
const res1 = await fetch("https://bell.astroteam.site/api/x402/market-intel");
if (res1.status === 402) {
  const { payTo, amountStroops } = (await res1.json()).accepts[0];
  const payTxHash = await invokeSubcardPay(walletId, agentKp, payTo, amountStroops);

  const intel = await fetch("https://bell.astroteam.site/api/x402/market-intel", {
    headers: { "X-Payment-Tx": payTxHash },
  }).then((r) => r.json());
  console.log("Unlocked Oracle Intel:", intel.intelligence.oracle);
}`,
    cap46: `// Lõi xác thực hậu lượng tử Protocol 30 trong contracts/bell_wallet/src/lib.rs
fn verify_mldsa_action(env: &Env, action: u32, payload: &Bytes, sig: &Bytes) {
    require_not_frozen(env);               // BW-01: Chặn khi Panic / Duress Lock
    require_solo(env);                     // BW-02: Bắt buộc Quorum 2-of-3 khi bật
    let msg = build_domain_msg(env, action, nonce, payload);
    let ctx = Bytes::from_slice(env, b"bell-wallet-v2");
    env.crypto().ml_dsa_44_verify(&pk, &msg, sig, &ctx); // CAP-87 Native Host Function
}`,
  },
  en: {
    connect: `// Connect Bell Wallet Chrome Extension from any Stellar dApp (SEP-43 + ML-DSA-44)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Install Bell Wallet Extension v3.1 first");

// 1. Request access (triggers Bell Wallet Pre-Flight approval window)
const account = await wallet.requestAccess();
console.log("Connected:", account.walletId, account.mode); // PQ_SHIELD

// 2. Sign a Post-Quantum challenge (NIST FIPS 204 ML-DSA-44)
const pqProof = await wallet.signMessage("Login to MyStellarApp @ ledger #6444620");
console.log(pqProof.algorithm, pqProof.signatureHex.length / 2, "bytes");`,
    x402: `// Autonomous AI Agent settling HTTP 402 (x402) Paid API via Bell Wallet Sub-Card
const res1 = await fetch("https://bell.astroteam.site/api/x402/market-intel");
if (res1.status === 402) {
  const { payTo, amountStroops } = (await res1.json()).accepts[0];
  const payTxHash = await invokeSubcardPay(walletId, agentKp, payTo, amountStroops);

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
    let ctx = Bytes::from_slice(env, b"bell-wallet-v2");
    env.crypto().ml_dsa_44_verify(&pk, &msg, sig, &ctx); // CAP-87 Native Host Function
}`,
  },
};

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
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
    title.textContent = "GET /api/x402/market-intel";
    out.textContent = isEn ? "Sending live request to /api/x402/market-intel…" : "Đang gửi request trực tiếp tới /api/x402/market-intel…";
    try {
      const r = await fetch("/api/x402/market-intel");
      const d = await r.json().catch(() => ({}));
      out.textContent = [`$ GET /api/x402/market-intel  (X-Payment-Tx: <none>)`, `<- HTTP ${r.status} Payment Required`, "", JSON.stringify(d.accepts?.[0] || d, null, 2)].join("\n");
      verdict.textContent = isEn
        ? (r.status === 402 ? "REFUSED (HTTP 402) — Paid API stays gated until Sub-Card settles on-chain." : `Status ${r.status}`)
        : (r.status === 402 ? "TỪ CHỐI (HTTP 402) — API khóa chặt cho tới khi Sub-Card thanh toán on-chain." : `Status ${r.status}`);
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "x402_replay") {
    const usedTx = "1b780163c042b7a35d756fdfdcd768f548dc1c16f3e0cdf34d9a9362dacdb82d";
    title.textContent = "ANTI-REPLAY · Reuse consumed x402 hash";
    out.textContent = isEn ? "Re-submitting consumed TX receipt…" : "Đang gửi lại biên lai giao dịch đã sử dụng…";
    try {
      const r = await fetch("/api/x402/market-intel", { headers: { "x-payment-tx": usedTx } });
      const d = await r.json().catch(() => ({}));
      out.textContent = [`$ GET /api/x402/market-intel`, `  X-Payment-Tx: ${usedTx}`, `<- HTTP ${r.status} Conflict`, "", JSON.stringify(d, null, 2)].join("\n");
      verdict.textContent = isEn
        ? (r.status === 409 ? "REFUSED (HTTP 409) — Live anti-replay guard rejected duplicate receipt." : `Status ${r.status}`)
        : (r.status === 409 ? "TỪ CHỐI (HTTP 409) — Bộ chặn phát lại đã từ chối biên lai trùng." : `Status ${r.status}`);
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "ssrf_webhook") {
    title.textContent = "BW-03 · Internal Webhook Rejection";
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
        `<- HTTP ${r.status} Bad Request`,
        "",
        JSON.stringify(d, null, 2),
      ].join("\n");
      verdict.textContent = isEn
        ? (r.status === 400 ? "REFUSED (HTTP 400) — Internal webhook blocked at API gateway." : `Status ${r.status}`)
        : (r.status === 400 ? "TỪ CHỐI (HTTP 400) — Webhook nội bộ bị chặn ngay ở cổng API." : `Status ${r.status}`);
    } catch (e) { out.textContent = String(e); }
    return;
  }

  if (kind === "duress_exit") {
    title.textContent = "ON-CHAIN PROOF · BW-01 Instant Exit under Duress Lock";
    out.textContent = (isEn ? [
      `// Contract: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Owner enables Duress Lock -> TX 7e65773ea6b7…7ce1a0af5 [SUCCESS]`,
      `2. Attempt instant_exit_all(recipient, valid_mldsa44_sig):`,
      ``,
      `<- Soroban VM: HostError: Error(Contract, #wallet_frozen)`,
      `<- Status: REVERTED (0 stroops moved · 100% assets stay locked)`,
      `<- Watchdog 24/7: CRITICAL_DURESS_ALARM dispatched`,
    ] : [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Chủ ví bật Duress Lock -> TX 7e65773ea6b7…7ce1a0af5 [SUCCESS]`,
      `2. Thử gọi instant_exit_all(recipient, valid_mldsa44_sig):`,
      ``,
      `<- Soroban VM: HostError: Error(Contract, #wallet_frozen)`,
      `<- Trạng thái: REVERTED (0 stroops rời ví · 100% tài sản giữ nguyên)`,
      `<- Watchdog 24/7: Đã gửi CRITICAL_DURESS_ALARM`,
    ]).join("\n");
    verdict.textContent = isEn
      ? "REFUSED ON-CHAIN — Verified in Rust tests & live Protocol 30 Testnet."
      : "TỪ CHỐI ON-CHAIN — Đã kiểm chứng cả Rust Test & Testnet Live.";
    return;
  }

  if (kind === "phishing_cap") {
    title.textContent = "ON-CHAIN PROOF · BW-07 Unknown-Recipient & Merchant Cap";
    out.textContent = (isEn ? [
      `// Contract: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Daily limit 8 XLM · Unknown-recipient cap 2 XLM (TX 9151ba6d…59468531)`,
      `2. Attempt sending 3 XLM to an unlisted address:`,
      `<- Soroban VM: REVERTED [untrusted_send_above_cap]`,
      ``,
      `3. Attempt AI Agent Sub-Card paying 0.5 XLM to an unapproved merchant:`,
      `<- Soroban VM: REVERTED [subcard_unapproved_merchant]`,
    ] : [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet)`,
      `1. Hạn mức ngày 8 XLM · Trần ví lạ 2 XLM (TX 9151ba6d…59468531)`,
      `2. Thử gửi 3 XLM sang địa chỉ chưa nằm trong sổ tin cậy:`,
      `<- Soroban VM: REVERTED [untrusted_send_above_cap]`,
      ``,
      `3. Thử dùng Thẻ phụ AI Agent trả 0.5 XLM cho Merchant ngoài danh sách:`,
      `<- Soroban VM: REVERTED [subcard_unapproved_merchant]`,
    ]).join("\n");
    verdict.textContent = isEn
      ? "REFUSED ON-CHAIN — Protects both personal transfers & AI Agent Sub-Cards."
      : "TỪ CHỐI ON-CHAIN — Bảo vệ đồng thời ví cá nhân & Thẻ phụ AI Agent.";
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
    out.textContent = t("ext_found").replace("{v}", window.bellWallet.version || "3.1.0");
    if (el("btn-test-ext-sign")) el("btn-test-ext-sign").disabled = false;
  } else {
    out.textContent = t("ext_idle");
  }
}

function applyLanguage(lang) {
  currentLang = lang === "vi" ? "vi" : "en";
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
    const tag = inline.querySelector(".res-tag");
    if (tag) tag.textContent = `${cid.slice(0, 6)}…${cid.slice(-4)} ↗`;
  }
  try {
    const h = await (await fetch("/api/health")).json();
    if (h.ok) {
      if (el("tel-ledger")) el("tel-ledger").textContent = `#${h.latestLedger}`;
      if (el("tel-sponsor")) el("tel-sponsor").textContent = `${Number(h.balanceXlm || 0).toLocaleString()} XLM`;
      if (el("tel-x402")) el("tel-x402").textContent = `20 TX · x402: ${h.x402PaidCalls || 0}`;
    }
  } catch {}
  try {
    const o = await (await fetch("/api/oracle/prices")).json();
    if (o.ok) {
      liveOracleUsd = Number(o.xlmUsd || 0.1205);
      if (el("tel-oracle")) el("tel-oracle").textContent = `$${o.xlmUsd}`;
      if (el("tel-peg")) el("tel-peg").textContent = o.pegStatus;
      updatePreviewMode(currentPreview);
    }
  } catch {}
}

// Floating nav scroll state
const navEl = el("site-nav");
if (navEl) {
  const onScroll = () => navEl.classList.toggle("scrolled", window.scrollY > 24);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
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
  } catch (e) { out.textContent = `Error: ${e.message || e}`; }
});
el("btn-test-ext-sign")?.addEventListener("click", async () => {
  if (!window.bellWallet) return;
  try {
    const sig = await window.bellWallet.signMessage(`Bell Wallet Auth @ ${new Date().toISOString()}`);
    el("ext-demo-out").textContent = `${sig.algorithm} (${(sig.signatureHex || "").length / 2} B): ${String(sig.signatureHex || "").slice(0, 44)}…`;
  } catch (e) { el("ext-demo-out").textContent = `Error: ${e.message || e}`; }
});

// Boot
setQr("mobile-qr", "https://bell.astroteam.site/wallet/app/");
applyLanguage(currentLang);
hydrateTelemetry();
