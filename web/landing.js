import { WALLET_CONFIG } from "./config.js?v=4.1.3";
import { renderQrSvg } from "./crypto-ux.js?v=4.1.3";

const el = (id) => document.getElementById(id);
const EXPERT_BASE = "https://stellar.expert/explorer/testnet";
const LANG_KEY = "bell_wallet_lang";
// Wallet product version shown in the UI (independent from the relayer's own /api/health version).
const WALLET_VERSION = "4.1.1";

let currentLang = (localStorage.getItem(LANG_KEY) === "vi") ? "vi" : "en";
let currentPreview = "vault";
let currentCheck = 0;
let currentLabCase = "x402_unpaid";
let activeCodeTab = "connect";
let liveOracleUsd = 0.1205;

const I18N = {
  vi: {
    page_title: "Bell Wallet v4.1.1 — Ví Stellar Có Khiên Bảo Vệ",
    nav_feat: "Tính năng",
    nav_sec: "Bảo mật",
    nav_dev: "Nhà phát triển",
    nav_dl: "Tải về",
    nav_cta: "Mở App",
    hero_kicker: "Bell Wallet v4.1.1 · Stellar Mainnet & Protocol 30 Preview · Tự quản hoàn toàn",
    hero_h1_a: "Ví Stellar có khiên bảo vệ,",
    hero_h1_b: "vững trước kỷ nguyên lượng tử.",
    hero_sub: "Tài khoản Checking (G…) chạy trên Mainnet & Testnet với 12 từ BIP-39 và 1-TX Horizon Swap — kết hợp Quantum Vault (C…) tùy chọn bảo vệ bằng ML-DSA-44 và hạn mức chống lừa đảo theo từng tài sản.",
    cta_ext: "Thêm vào Chrome (v4.1.1)",
    cta_web: "Mở Web App",
    hero_trust: "Vault tham chiếu đang chạy on-chain",
    tel_1: "Block Testnet mới nhất",
    tel_2: "Giá thị trường XLM / USD",
    tel_3: "Quỹ Tài trợ Gas tùy chọn",
    tel_4: "Kiến trúc Bảo mật",
    stage_title: "Một cụm 12 từ BIP-39, ba tầng bảo vệ",
    mode_1: "Checking (G…)",
    mode_2: "Quantum Vault (C…)",
    mode_3: "Chế độ Cold-PQ",
    feat_tag: "KIẾN TRÚC BELL WALLET v4.1.1",
    feat_h2: "Nhanh như ví Checking, chắc như két Quantum Vault.",
    feat_lead: "Khởi tạo trong vài giây với cụm 12 từ BIP-39 chuẩn trên Stellar Mainnet & Testnet, và kích hoạt Quantum Vault (C…) bất cứ khi nào tài sản lớn lên.",
    b1_h3: "Checking (G…) + Quantum Vault (C…)",
    b1_p: "Dùng Checking (G…) để nạp từ sàn CEX, kết nối dApp chuẩn Freighter và thanh toán trên Mainnet/Testnet. Chuyển khoản tiết kiệm sang Quantum Vault (C…) để khóa hạn mức XLM & USDC riêng biệt cùng Danh bạ tin cậy on-chain.",
    b1_u1: "Checking (G…) · Mainnet & Testnet",
    b1_t1: "12 từ BIP-39",
    b1_u2: "Gửi 5.00 USDC dưới hạn mức 5 XLM",
    b1_t2: "Chặn · Tách theo tài sản",
    b1_u3: "Địa chỉ lạ vượt trần an toàn",
    b1_t3: "Yêu cầu ML-DSA-44",
    b2_h3: "Khôi phục tất định & Chế độ Cold-PQ",
    b2_p: "Cụm 12 từ BIP-39 / SEP-0005 tự động khôi phục cả Checking (G…) lẫn Quantum Vault (C…) nhờ salt tất định. Tùy chọn gỡ khóa ML-DSA-44 khỏi trình duyệt ở Chế độ Cold-PQ.",
    b2_u1: "Khôi phục 12 từ → G… + C…",
    b2_t1: "Salt tất định",
    b2_u2: "Chế độ Cold-PQ tùy chọn",
    b2_t2: "Tách khóa PQ khỏi trình duyệt",
    b2_u3: "Sàn thời gian chờ Rút toàn bộ",
    b2_t3: "≥ 24 giờ (17.280 block)",
    b3_h3: "1-TX Direct Horizon DEX Swap",
    b3_p: "Swap XLM ⇄ USDC trực tiếp trên Horizon strict-send path payment từ Checking (G…) trong đúng 1 giao dịch nguyên tử — tự tạo trustline USDC, không phụ thuộc relayer.",
    b3_t1: "1-TX Horizon trực tiếp",
    b3_u2: "Kết nối RPC & Horizon trực tiếp",
    b3_t2: "Không điểm nghẽn Relayer",
    b4_h3: "Mobile Passkey 0 Gas tùy chọn",
    b4_p: "Liên kết Face ID, Vân tay Android hoặc Bluetooth Hybrid Passkey để chi tiêu nhỏ 0 gas tiện lợi — bị giới hạn on-chain bởi hạn mức từng tài sản và xác thực WebCrypto Proof-of-Possession cục bộ.",
    b4_u1: "Chốt bảo vệ đăng ký",
    b4_u2: "Chi tiêu trong trần & Check-In",
    b4_t2: "0 XLM Gas",
    b5_h3: "Pro Web: Guardians 2-of-3 & x402",
    b5_p: "Mở rộng trên Cổng Web với Guardians 2-of-3 hậu lượng tử đa thiết bị (chặn mọi đường tắt rút nhanh 1 khóa), Kế thừa Merkle riêng tư và Thẻ phụ AI Agent x402 có ngân sách.",
    b5_u1: "Thực thi đồng thuận 2-of-3",
    b5_t2: "Danh sách Merchant duyệt",
    chk_tag: "KIẾN TRÚC PROTOCOL 30",
    chk_h2: "5 lớp kiểm duyệt on-chain, không đường tắt.",
    chk_lead: "Mọi thao tác trên Quantum Vault (C…) đều đi qua 5 chốt mật mã trong hợp đồng Soroban. Chỉ cần 1 chốt không đạt, giao dịch hoàn nguyên và không có tiền nào rời két.",
    c1_t: "01 · Chữ ký Hậu Lượng Tử (CAP-87)",
    c1_d: "Ngữ cảnh tách biệt ràng buộc mạng, mã hợp đồng, hành động và nonce chống phát lại xuyên chuỗi, kèm trường mldsa_pk_hash phát hiện xoay khóa.",
    c2_t: "02 · WebAuthn P-256 + Cờ UV (CAP-51)",
    c2_d: "Bắt buộc cả hai cờ Hiện diện (UP) và Xác thực sinh trắc (UV) trên hợp đồng, kết hợp WebCrypto Proof-of-Possession cục bộ khi đăng ký.",
    c3_t: "03 · Khóa Đóng Băng Khẩn Cấp (BW-01)",
    c3_d: "Chặn toàn bộ dòng tiền rời hợp đồng — kể cả rút nhanh toàn bộ — cho tới khi mở khóa chính thức bằng chữ ký ML-DSA-44.",
    c4_t: "04 · Hạn mức theo tài sản & Trần ví lạ (BW-07)",
    c4_d: "Tách riêng hạn mức ngày và trần địa chỉ lạ cho từng tài sản XLM/USDC nên hạn mức XLM không bao giờ mở khóa chi tiêu USDC.",
    c5_t: "05 · Sàn chờ 24h & Quorum 2-of-3 (BW-02)",
    c5_d: "Bắt buộc thời gian chờ tối thiểu 24 giờ cho lệnh rút hẹn giờ và chặn hoàn toàn đường tắt 1 khóa khi bật Guardians 2-of-3.",
    lab_tag: "PHÒNG THỬ NGHIỆM TRỰC TIẾP",
    lab_h2: "Tự tay kiểm chứng các chốt bảo mật.",
    lab_lead: "Gửi yêu cầu thật tới Relayer hoặc xem bằng chứng REVERT đã xác minh trên Stellar Protocol 30 Testnet.",
    a1_t: "Gọi Paid API x402 chưa thanh toán",
    a1_s: "Gửi GET /api/x402/market-intel thật không kèm biên lai",
    a2_t: "Dùng lại biên lai TX đã xác thực",
    a2_s: "Gửi lại mã giao dịch đã tiêu thụ 1b780163…db82d",
    a3_t: "Chặn URL Webhook nội bộ",
    a3_s: "Gửi POST /api/watchdog/register với địa chỉ 127.0.0.1",
    a4_t: "Vượt rào Fast Exit khi đang đóng băng hoặc bật Guardians",
    a4_s: "Bằng chứng từ chối on-chain trên Soroban Protocol 30 (v4.1.1)",
    a5_t: "Vượt hạn mức USDC chéo tài sản & Trần địa chỉ lạ",
    a5_s: "Bằng chứng hợp đồng tách hạn mức từng tài sản & chặn ví lạ",
    lab_rerun: "Chạy lại",
    lab_audit: "Xem Audit Report ↗",
    p1_t: "Mã nguồn mở & SEP-55",
    p1_p: "Mỗi bản Wasm phát hành đều có chữ ký chứng thực nguồn build trên GitHub Actions.",
    p2_t: "Mã hóa cục bộ & Cô lập phiên",
    p2_p: "Mã hóa bằng Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM; cụm 12 từ và khóa PQ không bao giờ lưu vào session storage.",
    p3_t: "Duyệt giao dịch rõ ràng",
    p3_p: "Pre-Flight Guard hiển thị rõ độ tin cậy người nhận, hạn mức từng tài sản và nguồn gốc dApp đã xác minh trước khi ký.",
    p4_t: "Khôi phục 12 từ & .bellkey.json",
    p4_p: "Khôi phục đồng bộ Checking (G…) và Quantum Vault (C…) từ 1 cụm BIP-39 hoặc bản sao lưu mã hóa .bellkey.json v3.",
    dev_tag: "DÀNH CHO NHÀ PHÁT TRIỂN",
    dev_h2: "Tích hợp ví & thanh toán x402 trong vài dòng code.",
    dev_lead: "Extension cung cấp window.bellWallet kèm shim tương thích Freighter để mọi dApp Stellar trên Mainnet hoặc Testnet ký Ed25519 hoặc chứng thực hậu lượng tử ML-DSA-44 dễ dàng.",
    copy_code: "Copy Code",
    copied_code: "Đã Copy",
    try_vault: "Bell Vault Pro ↗",
    dl_tag: "CÀI ĐẶT BELL WALLET v4.1.1",
    dl_h2: "Tải xuống để bắt đầu.",
    dl_lead: "Dùng Chrome Extension MV3 chủ lực hoặc Offline Web PWA — đồng bộ qua cụm 12 từ BIP-39 hoặc file sao lưu mã hóa .bellkey.json v3.",
    dl1_p: "Checking (G…) trên Mainnet & Testnet, Quantum Vault (C…) Preview, 12 từ BIP-39, 1-TX Horizon Swap & kết nối dApp tương thích Freighter (MV3 v4.1.1).",
    dl1_guide_t: "Hướng dẫn cài nhanh (3 bước)",
    dl1_s1: "Tải file bell-wallet-extension-v4.1.1-cws.zip và giải nén.",
    dl1_s2: "Mở chrome://extensions và bật Developer mode.",
    dl1_s3: "Bấm Load unpacked rồi chọn thư mục vừa giải nén.",
    dl1_b1: "Tải bản v4.1.1 (.zip)",
    dl1_b2: "Kết nối thử",
    dl1_b3: "Ký ML-DSA-44",
    dl2_h3: "Web PWA & Di động",
    dl2_p: "Mở Offline Web PWA trực tiếp trên điện thoại/máy tính, hoặc quản trị Guardians 2-of-3 trên Bell Vault Pro. Bản APK Mobile Native tạm đóng băng trong lúc hoàn thiện plugin gốc.",
    dl2_qrt: "Quét mở trên iPhone / Android",
    dl2_qrp: "Mở Offline Web PWA và thêm vào màn hình chính.",
    dl3_t: "Web App (PWA)",
    dl3_b1: "Mở Web PWA →",
    dl2_pro: "Guardians 2-of-3 & Kế thừa →",
    dl2_mob_t: "Mobile Native APK",
    dl2_b1: "Tạm đóng băng / Sắp ra mắt — hãy dùng Chrome Extension hoặc Web PWA",
    faq_h: "Câu hỏi nhanh",
    faq1_q: "Checking (G…) và Quantum Vault (C…) khác nhau như thế nào?",
    faq1_a: "Checking (G…) là tài khoản Stellar SEP-0005 chuẩn dùng được ngay trên cả Mainnet và Testnet cho nạp sàn CEX, dApp tương thích Freighter và 1-TX Horizon Swap. Quantum Vault (C…) là tài khoản thông minh Protocol 30 Testnet Preview tùy chọn bổ sung chữ ký ML-DSA-44 và hạn mức chống lừa đảo theo từng tài sản.",
    faq2_q: "Cụm 12 từ có khôi phục được cả Checking lẫn Quantum Vault không?",
    faq2_a: "Có. Ở v4.1.1, cụm 12 từ BIP-39 suy diễn khóa Checking (G…), hạt giống ML-DSA-44 và salt hợp đồng tất định để tự động tìm lại Quantum Vault (C…) mà không cần lưu tay mã hợp đồng.",
    faq3_q: "Chế độ Cold-PQ bảo vệ trước mã độc trình duyệt thế nào?",
    faq3_a: "Mặc định khóa được mã hóa cục bộ bằng Memory-Hard 4MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM và cụm 12 từ/khóa PQ không bao giờ lưu vào chrome.storage.session. Khi bật Chế độ Cold-PQ, Chrome xóa hẳn khóa bí mật ML-DSA-44 nên mọi xâm nhập trình duyệt đều bị nhốt trong hạn mức ngày on-chain.",
    res_h2: "Tài liệu kiểm chứng",
    r1_p: "Toàn bộ mã nguồn hợp đồng Rust Protocol 30, MV3 Extension & Web",
    r2_p: "8 chốt bảo mật (BW-01 → BW-08), bản vá v4.1.1 & 10.000 ca fuzzing",
    r3_p: "Chữ ký chứng thực Wasm tái lập tự động qua GitHub Actions",
    r4_p: "Kiểm tra trực tiếp hợp đồng Bell Wallet v4.1.1 trên Stellar Expert",
    foot_tag: "Ví Stellar có khiên bảo vệ — Checking Mainnet & Quantum Vault Protocol 30",
    ft_app: "Web App",
    ft_priv: "Quyền riêng tư",
    ext_idle: "Cài Extension v4.1.1 rồi bấm \"Kết nối thử\" để mở hộp thoại duyệt trực tiếp.",
    ext_found: "Đã phát hiện Bell Wallet Extension v{v}. Bấm \"Kết nối thử\" để kiểm tra kết nối dApp.",
    ext_missing: "Chưa phát hiện Extension trên trình duyệt này. Hãy tải file .zip, giải nén và cài qua Load unpacked rồi tải lại trang.",
    ext_opening: "Đang mở hộp thoại duyệt trên Bell Wallet Extension…",
    ext_ok: "ĐÃ KẾT NỐI:\n",
  },
  en: {
    page_title: "Bell Wallet v4.1.1 — The Guarded Stellar Wallet",
    nav_feat: "Features",
    nav_sec: "Security",
    nav_dev: "Developers",
    nav_dl: "Download",
    nav_cta: "Open App",
    hero_kicker: "Bell Wallet v4.1.1 · Stellar Mainnet & Protocol 30 Preview · Non-Custodial",
    hero_h1_a: "The Guarded Stellar Wallet,",
    hero_h1_b: "built for the quantum era.",
    hero_sub: "Everyday Checking (G…) on Mainnet & Testnet with 12-word BIP-39 and 1-TX Horizon Swap — paired with an opt-in Quantum Vault (C…) enforcing ML-DSA-44 and per-asset anti-phishing caps.",
    cta_ext: "Add to Chrome (v4.1.1)",
    cta_web: "Open Web App",
    hero_trust: "Reference vault live on-chain",
    tel_1: "Latest Testnet Ledger",
    tel_2: "XLM / USD Market Price",
    tel_3: "Optional Gas Sponsor",
    tel_4: "Security Architecture",
    stage_title: "One 12-word wallet, three protection tiers",
    mode_1: "Checking (G…)",
    mode_2: "Quantum Vault (C…)",
    mode_3: "Cold-PQ Mode",
    feat_tag: "BELL WALLET v4.1.1 ARCHITECTURE",
    feat_h2: "Everyday Checking speed, guarded Vault control.",
    feat_lead: "Start in seconds with a standards-compliant 12-word BIP-39 phrase on Stellar Mainnet & Testnet, then opt into Quantum Vault protection whenever your balance grows.",
    b1_h3: "Checking (G…) + Quantum Vault (C…)",
    b1_p: "Use Checking (G…) for CEX deposits, Freighter-compatible dApps, and Mainnet/Testnet payments. Move savings into Quantum Vault (C…) for independent per-asset XLM & USDC caps and on-chain Trusted Contacts.",
    b1_u1: "Checking (G…) · Mainnet & Testnet",
    b1_t1: "12-Word BIP-39",
    b1_u2: "5.00 USDC under 5 XLM Cap",
    b1_t2: "Blocked · Per-Asset Cap",
    b1_u3: "Unknown Recipient Over Cap",
    b1_t3: "Requires ML-DSA-44",
    b2_h3: "Deterministic Recovery & Cold-PQ Mode",
    b2_p: "Your 12-word BIP-39 / SEP-0005 phrase deterministically rediscovers both Checking (G…) and Quantum Vault (C…) via deterministic salt. Optionally strip the ML-DSA-44 secret from your browser in Cold-PQ Mode.",
    b2_u1: "12-Word Restore → G… + C…",
    b2_t1: "Deterministic Salt",
    b2_u2: "Optional Cold-PQ Mode",
    b2_t2: "PQ Key Off-Browser",
    b2_u3: "Timelocked Fast Exit Floor",
    b2_t3: "≥ 24h (17,280 ledgers)",
    b3_h3: "1-TX Direct Horizon DEX Swap",
    b3_p: "Swap XLM ⇄ USDC directly against Stellar Horizon strict-send path payments from Checking (G…) in one atomic transaction — auto-adding the USDC trustline with zero relayer dependency.",
    b3_t1: "1-TX Horizon Live",
    b3_u2: "Direct RPC & Horizon",
    b3_t2: "Zero Relayer SPOF",
    b4_h3: "Optional 0-Gas Mobile Passkey",
    b4_p: "Link iPhone Face ID, Android Fingerprint, or Bluetooth Hybrid Passkey as optional 0-gas daily convenience — bounded on-chain by per-asset caps and verified locally via WebCrypto Proof-of-Possession.",
    b4_u1: "Registration Guard",
    b4_u2: "Within-Cap Spend & Check-In",
    b4_t2: "0 XLM Gas",
    b5_h3: "Pro Web: 2-of-3 Guardians & x402",
    b5_p: "Upgrade on the Web Portal to multi-device 2-of-3 Post-Quantum Guardians (blocking all single-key fast-exit bypasses), Private Merkle Inheritance, and budgeted x402 AI Agent Sub-Cards.",
    b5_u1: "2-of-3 Quorum Enforcement",
    b5_t2: "Merchant Whitelist",
    chk_tag: "PROTOCOL 30 ARCHITECTURE",
    chk_h2: "Five on-chain checks, zero shortcuts.",
    chk_lead: "Every Quantum Vault (C…) action passes through hardened Soroban gates. If any check fails, the contract reverts and zero funds move.",
    c1_t: "01 · Post-Quantum Signature (CAP-87)",
    c1_d: "Domain-separated context binding network, contract ID, action, and nonce against cross-chain replay, with on-chain mldsa_pk_hash staleness detection.",
    c2_t: "02 · WebAuthn P-256 + UV Flag (CAP-51)",
    c2_d: "Enforces both User Present (UP) and User Verified (UV) biometric flags on-chain, paired with local WebCrypto Proof-of-Possession before registration.",
    c3_t: "03 · Emergency Panic Freeze (BW-01)",
    c3_d: "Blocks all contract outflows — including instant full-exit — until explicitly unlocked with a verified ML-DSA-44 signature.",
    c4_t: "04 · Per-Asset Daily & Unknown Caps (BW-07)",
    c4_d: "Enforces independent per-asset daily allowances and unknown-recipient ceilings so an XLM limit never unlocks USDC spending.",
    c5_t: "05 · 24h Exit Floor & 2-of-3 Quorum (BW-02)",
    c5_d: "Enforces a mandatory 24-hour minimum cooldown on timelocked exits and blocks all single-key fast-exit shortcuts when 2-of-3 Guardians are active.",
    lab_tag: "LIVE VERIFICATION LAB",
    lab_h2: "Go ahead, test the gates.",
    lab_lead: "Run a live request against our Relayer or inspect verified Protocol 30 on-chain revert proofs.",
    a1_t: "Unpaid x402 API request",
    a1_s: "Live GET /api/x402/market-intel without receipt",
    a2_t: "Replayed TX receipt",
    a2_s: "Re-submitting consumed hash 1b780163…db82d",
    a3_t: "Internal / private webhook URL",
    a3_s: "Live POST /api/watchdog/register with 127.0.0.1",
    a4_t: "Fast Exit bypass under Freeze or Guardians",
    a4_s: "Verified Soroban Protocol 30 on-chain revert (v4.1.1)",
    a5_t: "Cross-asset USDC cap & unknown-recipient guard",
    a5_s: "Verified per-asset cap & whitelist enforcement on-chain",
    lab_rerun: "Run again",
    lab_audit: "Read Audit Report ↗",
    p1_t: "Open Source & SEP-55 Verified",
    p1_p: "Every Wasm release carries signed GitHub Actions build provenance attestation.",
    p2_t: "Session-Isolated Local Crypto",
    p2_p: "Encrypted locally with Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM; mnemonics & PQ keys never enter session storage.",
    p3_t: "Clear Pre-Flight Signing",
    p3_p: "Inspect recipient trust, per-asset cap impact, and verified sender origin before approving any request.",
    p4_t: "Deterministic 12-Word & .bellkey.json",
    p4_p: "Recover both Checking (G…) and Quantum Vault (C…) from one BIP-39 phrase or unified encrypted .bellkey.json v3.",
    dev_tag: "FOR STELLAR DEVELOPERS",
    dev_h2: "Drop-in wallet & x402 integration.",
    dev_lead: "Bell Wallet injects window.bellWallet alongside a non-clobbering Freighter shim so any Stellar dApp on Mainnet or Testnet can sign Ed25519 transactions or ML-DSA-44 proofs in a few lines.",
    copy_code: "Copy Code",
    copied_code: "Copied",
    try_vault: "Bell Vault Pro ↗",
    dl_tag: "GET BELL WALLET v4.1.1",
    dl_h2: "Download to get started.",
    dl_lead: "Use our flagship Manifest V3 Chrome Extension or Offline Web PWA — portable across devices via 12-word BIP-39 or unified .bellkey.json v3.",
    dl1_p: "Checking (G…) on Mainnet & Testnet, opt-in Quantum Vault (C…) Preview, 12-word BIP-39, 1-TX Horizon Swap & Freighter-compatible dApp connector (MV3 v4.1.1).",
    dl1_guide_t: "How to load unpacked (3 steps)",
    dl1_s1: "Download bell-wallet-extension-v4.1.1-cws.zip and unzip it.",
    dl1_s2: "Open chrome://extensions and turn on Developer mode.",
    dl1_s3: "Click Load unpacked and select the extracted folder.",
    dl1_b1: "Download v4.1.1 (.zip)",
    dl1_b2: "Test Connect",
    dl1_b3: "Sign ML-DSA-44",
    dl2_h3: "Web PWA & Mobile",
    dl2_p: "Launch the Offline Web PWA on any phone or desktop browser, or manage 2-of-3 Guardians in Bell Vault Pro. Native Mobile APK is currently frozen while shared native plugins are built.",
    dl2_qrt: "Scan on iPhone / Android",
    dl2_qrp: "Open the Offline Web PWA & Add to Home Screen.",
    dl3_t: "Web App (PWA)",
    dl3_b1: "Launch Web PWA →",
    dl2_pro: "2-of-3 Guardians & Inheritance →",
    dl2_mob_t: "Mobile Native APK",
    dl2_b1: "Frozen / Coming Soon — use Chrome Extension or Web PWA",
    faq_h: "Quick answers",
    faq1_q: "What is the difference between Checking (G…) and Quantum Vault (C…)?",
    faq1_a: "Checking (G…) is a standard SEP-0005 Stellar account that works today on both Mainnet and Testnet for CEX deposits, Freighter-compatible dApps, and 1-TX Horizon Swaps. Quantum Vault (C…) is an optional Protocol 30 Testnet Preview smart account adding ML-DSA-44 verification and per-asset anti-phishing caps.",
    faq2_q: "Does my 12-word phrase recover both Checking and Quantum Vault?",
    faq2_a: "Yes. In v4.1.1, your 12-word BIP-39 phrase derives your Checking (G…) key, your ML-DSA-44 seed, and a deterministic contract salt so restoring 12 words automatically rediscovers your Quantum Vault (C…) without manual contract IDs.",
    faq3_q: "How does Cold-PQ Mode protect against browser malware?",
    faq3_a: "By default, keys stay encrypted locally with Memory-Hard 4MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM and mnemonics/PQ keys never enter chrome.storage.session. Enabling Cold-PQ Mode removes the ML-DSA-44 secret from Chrome entirely, trapping any browser compromise inside your on-chain per-asset daily caps.",
    res_h2: "Verified Resources",
    r1_p: "Rust Protocol 30 contract, MV3 Extension & Web source",
    r2_p: "Hardened gates (BW-01 → BW-08), v4.1.1 fixes & 10K fuzz tests",
    r3_p: "Signed reproducible Wasm build attestation",
    r4_p: "Inspect Bell Wallet v4.1.1 smart account on Stellar Expert",
    foot_tag: "The Guarded Stellar Wallet — Mainnet Checking & Protocol 30 Quantum Vault",
    ft_app: "Web App",
    ft_priv: "Privacy",
    ext_idle: "Install Extension v4.1.1, then click \"Test Connect\" to trigger the live approval dialog.",
    ext_found: "Bell Wallet Extension v{v} detected. Click \"Test Connect\" to test dApp signing.",
    ext_missing: "Extension not detected in this browser. Download the .zip, unzip and load unpacked via chrome://extensions, then refresh.",
    ext_opening: "Opening Bell Wallet approval dialog…",
    ext_ok: "CONNECTED:\n",
  },
};

const PREVIEWS = {
  vi: {
    checking: {
      addr: "GDGJZJ…HA2J",
      badge: "HOT · MAINNET / TESTNET", badgeClass: "wd-badge std", bal: "185.00 XLM",
      usdFn: (p) => `$${(185 * p + 42).toFixed(2)} USD · + 42.00 USDC`,
      limLbl: "Tài khoản Checking (G…)", limVal: "Sẵn sàng ngay (0 TX)", barW: "22%",
      rows: [
        ["Khởi tạo BIP-39", "12 từ + Quiz 2 từ", "tag-ok"],
        ["Horizon DEX Swap", "1-TX XLM ⇄ USDC", "tag-blue"],
        ["Tương thích dApp", "CEX & Freighter Shim", "tag-ok"],
      ],
      title: "Checking (G…) — Dùng ngay trên Stellar Mainnet & Testnet",
      desc: "Tài khoản Stellar SEP-0005 chuẩn cho giao dịch hằng ngày, nạp từ sàn CEX, kết nối dApp tương thích Freighter và Swap trực tiếp Horizon trong 1 giao dịch. Chuyển tiền tiết kiệm sang Quantum Vault bất cứ lúc nào.",
      cards: [
        ["KHỞI TẠO 0-TX", "Sẵn sàng sau 1 giây", "Sinh 12 từ BIP-39 kèm bước xác nhận 2 từ bắt buộc."],
        ["MAINNET & TESTNET", "Đổi mạng 1 chạm", "Chạy trực tiếp trên horizon.stellar.org, không phụ thuộc Relayer."],
        ["1-TX DEX SWAP", "XLM ⇄ USDC nguyên tử", "Tự thêm trustline USDC và đổi trực tiếp trên Horizon."],
        ["NÂNG CẤP 1 CHẠM", "Bật Quantum Vault (C…)", "Chuyển số dư lớn sang két ML-DSA-44 khi cần."],
      ],
    },
    vault: {
      addr: "CA4X4L…VEJK",
      badge: "PQ SHIELD · PREVIEW", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `$${(12450 * p + 250).toFixed(2)} USD · + 250.00 USDC`,
      limLbl: "Hạn mức XLM hôm nay", limVal: "200 / 500 XLM", barW: "40%",
      rows: [
        ["Hạn mức USDC riêng", "0 / 100 USDC", "tag-blue"],
        ["Trần địa chỉ lạ", "Tối đa 50 XLM · 25 USDC", "tag-blue"],
        ["Passkey 0 Gas (tùy chọn)", "WebCrypto PoP + Cờ UV", "tag-ok"],
      ],
      title: "Quantum Vault (C…) — ML-DSA-44 & hạn mức theo tài sản",
      desc: "Bản xem trước Protocol 30 Testnet. Bảo vệ XLM và USDC dài hạn bằng hợp đồng salt tất định (tự khôi phục từ 12 từ), tách riêng hạn mức theo từng tài sản và xác thực hậu lượng tử CAP-87 ML-DSA-44.",
      cards: [
        ["CAP-87 NATIVE", "Kháng máy tính lượng tử", "Xác thực NIST FIPS 204 ML-DSA-44 trực tiếp trên Soroban."],
        ["TÁCH THEO TÀI SẢN", "Hạn mức XLM ≠ USDC", "Hạn mức 5 XLM không bao giờ cho phép rút 5 USDC."],
        ["KHÔI PHỤC TẤT ĐỊNH", "12 từ tìm lại G… & C…", "Tự động kiểm tra mldsa_pk_hash nếu khóa đã xoay."],
        ["PASSKEY 0 GAS", "Tiện ích tùy chọn", "Đăng ký bắt buộc WebCrypto PoP, giới hạn trong trần ngày."],
      ],
    },
    coldpq: {
      addr: "CA4X4L…VEJK",
      badge: "COLD-PQ · ISOLATED", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `$${(12450 * p + 250).toFixed(2)} USD · PQ Key Off-Browser`,
      limLbl: "Mức phơi nhiễm trình duyệt", limVal: "GIỚI HẠN TRONG TRẦN", barW: "100%",
      rows: [
        ["Khóa ML-DSA-44 trên Chrome", "Đã gỡ (chỉ giữ khóa công khai)", "tag-ok"],
        ["Rút vượt trần / Đổi hạn mức", "Cần .bellkey.json ngoại tuyến", "tag-blue"],
        ["Sàn rút hẹn giờ / Guardians", "≥ 24h & require_solo()", "tag-ok"],
      ],
      title: "Chế độ Cold-PQ — Tách biệt nóng/lạnh thực sự cho trình duyệt",
      desc: "Xóa hoàn toàn khóa bí mật ML-DSA-44 khỏi Chrome sau khi sao lưu. Kể cả khi máy tính bị mã độc trình duyệt, kẻ tấn công vẫn bị khóa cứng trong hạn mức ngày/địa chỉ lạ on-chain.",
      cards: [
        ["TÁCH KHÓA THẬT", "Gỡ pqSkHex khỏi Chrome", "Trình duyệt chỉ giữ khóa công khai để theo dõi số dư."],
        ["CÔ LẬP PHIÊN", "Sạch chrome.storage.session", "Cụm 12 từ & khóa PQ không bao giờ lưu dạng thô trong RAM phiên."],
        ["SÀN CHỜ ≥ 24H", "Chặn đường tắt 20 giây", "Lệnh rút hẹn giờ bắt buộc tối thiểu 17.280 block (~24 giờ)."],
        ["QUORUM 2-OF-3", "Không vượt mặt Guardians", "Hợp đồng chặn mọi đường tắt rút nhanh 1 khóa khi bật Guardians."],
      ],
    },
  },
  en: {
    checking: {
      addr: "GDGJZJ…HA2J",
      badge: "HOT · MAINNET / TESTNET", badgeClass: "wd-badge std", bal: "185.00 XLM",
      usdFn: (p) => `$${(185 * p + 42).toFixed(2)} USD · + 42.00 USDC`,
      limLbl: "Checking Account (G…)", limVal: "Instant (0 TX)", barW: "22%",
      rows: [
        ["BIP-39 Onboarding", "12 words + 2-word quiz", "tag-ok"],
        ["Horizon DEX Swap", "1-TX XLM ⇄ USDC", "tag-blue"],
        ["dApp & CEX Ready", "Freighter Compatible", "tag-ok"],
      ],
      title: "Checking (G…) — Ready today on Stellar Mainnet & Testnet",
      desc: "A standard SEP-0005 Stellar account for everyday payments, CEX deposits, Freighter-compatible dApps, and 1-TX direct Horizon Swaps. Sweep excess savings into your Quantum Vault anytime.",
      cards: [
        ["0-TX ONBOARDING", "Ready in ~1 second", "Generates a 12-word BIP-39 phrase with mandatory 2-word verification."],
        ["MAINNET & TESTNET", "1-tap network switch", "Queries horizon.stellar.org directly with zero relayer dependency."],
        ["1-TX DEX SWAP", "Atomic XLM ⇄ USDC", "Auto-adds USDC trustline and settles in one Horizon transaction."],
        ["1-TAP VAULT", "Opt-in Quantum Vault (C…)", "Deploy a deterministic-salt smart vault whenever balances grow."],
      ],
    },
    vault: {
      addr: "CA4X4L…VEJK",
      badge: "PQ SHIELD · PREVIEW", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `$${(12450 * p + 250).toFixed(2)} USD · + 250.00 USDC`,
      limLbl: "XLM daily spending allowance", limVal: "200 / 500 XLM", barW: "40%",
      rows: [
        ["Independent USDC Cap", "0 / 100 USDC", "tag-blue"],
        ["Unknown Address Cap", "Max 50 XLM · 25 USDC", "tag-blue"],
        ["Optional 0-Gas Passkey", "WebCrypto PoP + UV Flag", "tag-ok"],
      ],
      title: "Quantum Vault (C…) — ML-DSA-44 & per-asset caps",
      desc: "Protocol 30 Testnet Preview. Protect long-term XLM and USDC inside a deterministic-salt smart account enforcing independent per-asset daily caps, unknown-recipient ceilings, and native CAP-87 ML-DSA-44 verification.",
      cards: [
        ["CAP-87 NATIVE", "Post-quantum resilient", "Native Soroban verification for NIST FIPS 204 ML-DSA-44."],
        ["PER-ASSET CAPS", "XLM != USDC limits", "A 5 XLM spending cap never permits a 5 USDC transfer."],
        ["DETERMINISTIC", "12 words recover G… & C…", "Checks on-chain mldsa_pk_hash to warn if keys were rotated."],
        ["0-GAS PASSKEY", "Optional convenience", "Verified via local WebCrypto PoP and bounded by daily caps."],
      ],
    },
    coldpq: {
      addr: "CA4X4L…VEJK",
      badge: "COLD-PQ · ISOLATED", badgeClass: "wd-badge", bal: "12,450.00 XLM",
      usdFn: (p) => `$${(12450 * p + 250).toFixed(2)} USD · PQ Key Off-Browser`,
      limLbl: "Browser exposure ceiling", limVal: "CAPPED ON-CHAIN", barW: "100%",
      rows: [
        ["ML-DSA-44 Secret in Chrome", "Removed (public key only)", "tag-ok"],
        ["Over-Cap / Policy Changes", "Offline .bellkey.json required", "tag-blue"],
        ["Exit Cooldown & Quorum", "≥ 24h & require_solo()", "tag-ok"],
      ],
      title: "Cold-PQ Mode — Genuine hot/cold separation for browsers",
      desc: "Remove the ML-DSA-44 secret key from Chrome after backing up your 12-word phrase or .bellkey.json. Even if browser malware steals the hot Checking key, funds above your daily caps cannot move.",
      cards: [
        ["OFF-BROWSER PQ", "Strips pqSkHex from Chrome", "Browser retains only the public key for balance & status inspection."],
        ["SESSION ISOLATED", "Clean chrome.storage.session", "Mnemonics and PQ private keys are never written to session storage."],
        ["24H EXIT FLOOR", "Blocks 20-second drain", "Timelocked fast exit enforces >= 17,280 ledgers (~24h) on-chain."],
        ["2-OF-3 QUORUM", "Zero solo bypasses", "Contract enforces require_solo() on fast exit when Guardians are active."],
      ],
    },
  },
};

const CHECK_META = [
  { id: "CHECK 01 / 05", label: "CAP-87 FIPS 204\nML-DSA-44 · PASS" },
  { id: "CHECK 02 / 05", label: "CAP-51 WebAuthn\nP-256 + UV · PASS" },
  { id: "CHECK 03 / 05", label: "BW-01 Guard\nNot Frozen · PASS" },
  { id: "CHECK 04 / 05", label: "BW-07 Guard\nPer-Asset Cap · PASS" },
  { id: "CHECK 05 / 05", label: "BW-02 Guard\n24h + Quorum · PASS" },
];

const CODE_SNIPPETS = {
  vi: {
    connect: `// Kết nối Bell Wallet v4.1.1 Chrome Extension từ mọi dApp Stellar (Mainnet & Testnet)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Cài Bell Wallet Extension v4.1.1 trước");

// 1. Yêu cầu kết nối (mở hộp thoại Pre-Flight Guard xác minh origin từ Chrome sender)
const account = await wallet.requestAccess();
console.log("Connected:", account.publicKey, account.network); // Checking G...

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
    cap46: `// Lõi bảo vệ hậu lượng tử v4.1.1 trong contracts/bell_wallet/src/lib.rs
pub const MIN_EXIT_COOLDOWN: u32 = 17_280; // Tối thiểu 24 giờ (~5s/block)

fn verify_mldsa_action(env: &Env, action: u32, payload: &Bytes, sig: &Bytes) {
    require_not_frozen(env);               // BW-01: Chặn khi đang Panic Freeze
    require_solo(env);                     // BW-02: Bắt buộc Quorum 2-of-3 khi bật
    let msg = build_domain_msg(env, action, nonce, payload);
    let ctx = Bytes::from_slice(env, b"bell-wallet-v2");
    env.crypto().ml_dsa_44_verify(&pk, &msg, sig, &ctx); // CAP-87 Native Host Function
}`,
  },
  en: {
    connect: `// Connect Bell Wallet v4.1.1 Chrome Extension from any Stellar dApp (Mainnet & Testnet)
const wallet = window.bellWallet;
if (!wallet?.isBellWallet) throw new Error("Install Bell Wallet Extension v4.1.1 first");

// 1. Request access (opens Pre-Flight approval window with verified Chrome sender origin)
const account = await wallet.requestAccess();
console.log("Connected:", account.publicKey, account.network); // Checking G...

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
    cap46: `// Protocol 30 Post-Quantum verification core (v4.1.1) in contracts/bell_wallet/src/lib.rs
pub const MIN_EXIT_COOLDOWN: u32 = 17_280; // Mandatory 24h minimum floor (~5s/ledger)

fn verify_mldsa_action(env: &Env, action: u32, payload: &Bytes, sig: &Bytes) {
    require_not_frozen(env);               // BW-01: Blocks outflows during Panic Freeze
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
  currentPreview = PREVIEWS[currentLang][key] ? key : "vault";
  const p = PREVIEWS[currentLang][currentPreview];
  if (!p) return;
  document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.preview === currentPreview));
  if (el("pv-addr")) el("pv-addr").textContent = p.addr;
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
        ? (r.status === 402 ? "REFUSED (HTTP 402) — Paid API stays gated until verified XDR payment settles on-chain." : `Status ${r.status}`)
        : (r.status === 402 ? "TỪ CHỐI (HTTP 402) — API khóa chặt cho tới khi giao dịch XDR hợp lệ xác nhận on-chain." : `Status ${r.status}`);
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

  if (kind === "freeze_exit") {
    title.textContent = "ON-CHAIN PROOF · BW-01/BW-02 Freeze, 24h Floor & Guardian Quorum";
    out.textContent = (isEn ? [
      `// Contract: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet v4.1.1)`,
      `1. Attempt enable_pq_shield(..., exit_cooldown = 4 ledgers):`,
      `<- Soroban VM: REVERTED [exit_cooldown_below_24h_min (< 17_280)]`,
      ``,
      `2. Attempt request_fast_exit() while 2-of-3 Guardians are active:`,
      `<- Soroban VM: REVERTED [guardian_quorum_required (require_solo)]`,
      ``,
      `3. Attempt instant_exit_all() while Emergency Freeze is active:`,
      `<- Soroban VM: REVERTED [wallet_frozen — 0 stroops moved]`,
    ] : [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet v4.1.1)`,
      `1. Thử bật enable_pq_shield(..., exit_cooldown = 4 ledgers):`,
      `<- Soroban VM: REVERTED [exit_cooldown_below_24h_min (< 17_280)]`,
      ``,
      `2. Thử gọi request_fast_exit() khi Guardians 2-of-3 đang bật:`,
      `<- Soroban VM: REVERTED [guardian_quorum_required (require_solo)]`,
      ``,
      `3. Thử gọi instant_exit_all() khi đang Khóa Đóng Băng khẩn cấp:`,
      `<- Soroban VM: REVERTED [wallet_frozen — 0 stroops rời két]`,
    ]).join("\n");
    verdict.textContent = isEn
      ? "REFUSED ON-CHAIN — Verified in Rust security tests & live Protocol 30 Testnet."
      : "TỪ CHỐI ON-CHAIN — Đã kiểm chứng cả Rust Test & Testnet Live.";
    return;
  }

  if (kind === "phishing_cap") {
    title.textContent = "ON-CHAIN PROOF · BW-07 Per-Asset & Unknown-Recipient Caps";
    out.textContent = (isEn ? [
      `// Contract: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet v4.1.1)`,
      `1. XLM daily limit = 5 XLM (ASSET_XLM=2); USDC cap unset (defaults to 0):`,
      `2. Attempt spending 5 USDC (ASSET_PRIMARY=1) under 5 XLM cap:`,
      `<- Soroban VM: REVERTED [asset_daily_limit_exceeded]`,
      ``,
      `3. Attempt sending 3 XLM to an unlisted address above 2 XLM unknown cap:`,
      `<- Soroban VM: REVERTED [untrusted_send_above_cap]`,
    ] : [
      `// Hợp đồng: ${WALLET_CONFIG.walletId} (Stellar Protocol 30 Testnet v4.1.1)`,
      `1. Hạn mức ngày XLM = 5 XLM (ASSET_XLM=2); hạn mức USDC chưa đặt (mặc định 0):`,
      `2. Thử chi 5 USDC (ASSET_PRIMARY=1) dưới hạn mức 5 XLM:`,
      `<- Soroban VM: REVERTED [asset_daily_limit_exceeded]`,
      ``,
      `3. Thử gửi 3 XLM tới địa chỉ lạ vượt trần 2 XLM:`,
      `<- Soroban VM: REVERTED [untrusted_send_above_cap]`,
    ]).join("\n");
    verdict.textContent = isEn
      ? "REFUSED ON-CHAIN — Independent per-asset caps isolate XLM and USDC allowances."
      : "TỪ CHỐI ON-CHAIN — Hạn mức tách riêng từng tài sản cô lập hoàn toàn XLM và USDC.";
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
    out.textContent = t("ext_found").replace("{v}", window.bellWallet.version || "4.1.1");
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
      if (el("tel-x402")) el("tel-x402").textContent = `v${WALLET_VERSION} · Hardened`;
    }
  } catch {}
  try {
    const o = await (await fetch("/api/oracle/prices")).json();
    if (o.ok) {
      liveOracleUsd = Number(o.xlmUsd || 0.1205);
      if (el("tel-oracle")) el("tel-oracle").textContent = `$${o.xlmUsd}`;
      if (el("tel-peg")) el("tel-peg").textContent = o.pegVerified ? (o.pegStatus || "LIVE") : "LIVE";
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

/* ==========================================================================
   v4.1.1 "Aurora" interactions — scroll reveal, pointer spotlight, trust strip
   All effects are opt-in and disable themselves under prefers-reduced-motion.
   ========================================================================== */
(function initAuroraInteractions() {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 1) Live on-chain reference vault strip (links to Stellar Expert).
  const trust = el("hero-trust");
  if (trust && WALLET_CONFIG?.walletId) {
    trust.href = `${EXPERT_BASE}/contract/${WALLET_CONFIG.walletId}`;
    const idEl = el("hero-trust-id");
    if (idEl) {
      idEl.textContent = `${WALLET_CONFIG.walletId.slice(0, 6)}…${WALLET_CONFIG.walletId.slice(-5)}`;
    }
  }

  // 2) Scroll reveal — progressive enhancement (no .js-reveal => everything visible).
  const revealSel = [
    ".sec-head", ".stage-shell", ".b-card", ".pillar", ".attack-btn",
    ".dev-layout", ".dl-row", ".lab-slab", ".check-card", ".ring-layout", ".dl-tiles",
  ].join(", ");
  const targets = Array.from(document.querySelectorAll(revealSel));
  if (targets.length && !reduce && "IntersectionObserver" in window) {
    const vh = window.innerHeight || 800;
    targets.forEach((t) => {
      const r = t.getBoundingClientRect();
      if (r.top < vh * 0.92 && r.bottom > 0) t.classList.add("is-in");
    });
    document.documentElement.classList.add("js-reveal");
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.1 });
    targets.forEach((t) => {
      if (t.classList.contains("is-in")) return;
      const siblings = t.parentElement ? Array.from(t.parentElement.children) : [];
      const idx = siblings.indexOf(t);
      t.style.setProperty("--reveal-delay", `${Math.min(Math.max(idx, 0), 6) * 55}ms`);
      io.observe(t);
    });
  } else {
    targets.forEach((t) => t.classList.add("is-in"));
  }

  // 3) Pointer spotlight on feature cards.
  if (!reduce && window.matchMedia("(hover: hover)").matches) {
    document.querySelectorAll(".b-card, .check-card").forEach((card) => {
      card.addEventListener("pointermove", (event) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        card.style.setProperty("--my", `${event.clientY - rect.top}px`);
      });
    });
  }
})();
