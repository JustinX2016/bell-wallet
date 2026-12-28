// Complete EN (default) / VI i18n controller for Bell Wallet Web & Mobile App (/wallet/app/)
const LANG_KEY = "bell_wallet_lang";

export const APP_I18N = {
  vi: {
    page_title: "Bell Wallet App — Ví Thông Minh trên Stellar Protocol 30",
    back_home: "Trang chủ",
    decoy_title: "Ví Chi Tiêu Cá Nhân (Standard)",
    decoy_sub: "Số dư khả dụng: 12.50 XLM · Tài khoản thường.",
    decoy_exit: "Đăng xuất",
    hero_eyebrow: "STELLAR PROTOCOL 30 · TESTNET TRỰC TIẾP",
    hero_h: "Ví Stellar Hậu Lượng Tử của bạn",
    hero_p: "Bắt đầu ở chế độ Ví Thường hoặc bật Khiên ML-DSA-44 bất cứ lúc nào — hỗ trợ gửi 0 gas bằng Passkey, hạn mức ngày, Rút nhanh 100% và kế thừa.",
    btn_create: "Tạo ví mới (30 XLM)",
    btn_pin_unlock: "Mở khóa Passcode / PIN",
    btn_export: "Sao lưu khóa",
    btn_import: "Khôi phục .bellkey.json",
    ep1_t: "Không cần seed phrase",
    ep1_p: "Ký giao dịch hằng ngày bằng Passkey với 0 XLM gas.",
    ep2_t: "Két bảo vệ hậu lượng tử",
    ep2_p: "Bật ML-DSA-44 và hạn mức ngày chỉ với một chạm.",
    ep3_t: "100% tự quản cục bộ",
    ep3_p: "Mã hóa cục bộ Memory-Hard 4MB + 600k PBKDF2.",
    m_lbl1: "Hợp đồng Ví",
    m_lbl2: "Chế độ & Quorum",
    m_lbl3: "Passkey & PIN",
    m_lbl4: "Kế thừa / Yield",
    tab_home: "Tổng quan",
    tab_shield: "Khiên & Rút nhanh",
    tab_rec: "Khôi phục & NFC",
    tab_sub: "Thẻ phụ & DEX",
    tab_inh: "Kế thừa & Watchdog",
    p1_h3: "Số dư & Nhận tiền",
    lim_lbl: "Hạn mức chi tiêu hôm nay",
    lim_sub: "Bật Khiên Hậu Lượng Tử để áp dụng hạn mức ngày & trần địa chỉ lạ.",
    qr_title: "Mã QR nhận tiền chuẩn SEP-7",
    btn_copy_addr: "Copy địa chỉ",
    btn_deposit: "+ Nạp 10 XLM",
    emg_lbl: "Khóa khẩn cấp",
    btn_panic: "Panic Freeze",
    btn_duress: "Duress Lock",
    btn_unfreeze: "Mở khóa (ML-DSA-44)",
    p2_h3: "Gửi tiền & Pre-Flight Guard",
    lbl_send_to: "Người nhận (G… hoặc C…)",
    btn_scan_qr: "Quét QR",
    lbl_send_amt: "Số lượng (XLM)",
    btn_send_owner: "Gửi (Chủ ví)",
    btn_send_passkey: "Gửi Passkey (0 Gas)",
    btn_send_pq: "Rút két PQ",
    pin_title: "Khóa Passcode / PIN cục bộ & Duress",
    pin_desc: "Mã hóa cục bộ Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM. Duress PIN mở ví mồi 12.5 XLM.",
    ph_pin_main: "PIN chính (6 số)",
    ph_pin_duress: "Duress PIN (tùy chọn)",
    btn_save_pin: "Lưu PIN cục bộ",
    btn_test_pin: "Thử mở khóa",
    log_h3: "Hoạt động On-Chain",
    btn_load_hist: "Tải lịch sử Horizon",
    s1_h3: "Khiên Hậu Lượng Tử & Sổ Tin cậy",
    lbl_cfg_limit: "Hạn mức ngày (XLM)",
    lbl_cfg_untrusted: "Trần địa chỉ lạ (XLM)",
    lbl_cfg_cd: "Cooldown Rút nhanh không cần khóa lạnh",
    opt_cd_4: "Demo nhanh: 4 ledgers (~20 giây)",
    opt_cd_720: "Thực tế nhanh: 1 giờ (720 ledgers)",
    opt_cd_4320: "An toàn cao: 6 giờ (4,320 ledgers)",
    opt_cd_17280: "Tối đa: 24 giờ (17,280 ledgers)",
    btn_enable_shield: "Bật Quantum Shield",
    btn_update_limit: "Lưu hạn mức ngày",
    btn_set_untrusted: "Lưu trần ví lạ",
    btn_disable_shield: "Tắt Shield",
    tc_title: "Danh bạ Tin cậy On-Chain",
    tc_desc: "Địa chỉ tin cậy dùng trọn hạn mức ngày; địa chỉ lạ bị giới hạn ở trần riêng.",
    ph_trust_addr: "Địa chỉ tin cậy G…",
    btn_add_trusted: "Thêm tin cậy",
    btn_check_trusted: "Kiểm tra",
    s2_h3: "Rút nhanh 100% toàn bộ tài sản",
    s2_desc: "Tự động chặn khi đang đóng băng / Duress hoặc bật 2-of-3. Tự thu hồi vốn Yield trước khi quét 100%.",
    lbl_exit_to: "Địa chỉ an toàn nhận 100%",
    pa_title: "Lộ trình A · Rút tức thì 2FA (~5s)",
    pa_desc: "Chủ ví / WebAuthn + ML-DSA-44 quét toàn bộ tài sản trong 1 block.",
    btn_instant_exit: "Rút 100% (Owner + ML-DSA)",
    btn_instant_exit_wa: "Rút 100% WebAuthn (0 Gas)",
    pb_title: "Lộ trình B · Cooldown + Watchdog",
    btn_req_exit: "1. Khởi tạo rút",
    btn_cancel_exit: "Hủy lệnh",
    btn_exec_exit: "2. Hoàn tất rút",
    r1_h3: "Khôi phục xã hội 2-of-3 Guardians",
    r1_desc: "Nâng cấp lên 3 Guardian ML-DSA-44 (Máy chính · Thẻ NFC · Người thân). Đổi Owner cần 2 chữ ký + timelock.",
    btn_up_2of3: "1. Nâng lên 2-of-3",
    btn_rec_prop: "2. G1 Đề xuất Owner",
    btn_rec_app: "3. G2 Duyệt (2/2)",
    btn_rec_exec: "4. Thực thi xoay Owner",
    r2_h3: "Chia mảnh Shamir 2-of-3 & Thẻ NFC",
    r2_desc: "Chia khóa khôi phục thành 3 mảnh GF(256) (ghép 2/3 để khôi phục; lộ 1 mảnh vô nghĩa). Hỗ trợ ghi/đọc thẻ Web NFC.",
    btn_sh_split: "Chia 3 mảnh",
    btn_sh_ver: "Kiểm thử ghép 1+3",
    btn_nfc_w: "Ghi mảnh #2 (NFC)",
    btn_nfc_r: "Đọc thẻ NFC",
    sc_h3: "Thẻ phụ Gia đình & AI Agent (x402)",
    sc_desc: "Cấp thẻ ngân sách cố định (2 XLM / chu kỳ) + merchant whitelist. Chạy luồng HTTP 402 → subcard_pay → HTTP 200.",
    btn_x402: "Chạy Live x402 AI Agent",
    btn_sc_1: "1. Cấp thẻ (2 XLM)",
    btn_sc_2: "2. Trả Merchant duyệt (1 XLM)",
    btn_sc_3: "3. Thử Merchant lạ",
    btn_sc_4: "4. Kill-Switch",
    dex_h3: "Cầu nối liên chuỗi & Auto-Yield",
    dex_title: "Swap Stellar DEX (Chống trượt giá 1%)",
    btn_dex_q: "Lấy báo giá",
    btn_dex_s: "Swap DEX",
    br_title: "Cầu nối nạp 1 bước (CCTP USDC)",
    btn_copy_br: "Copy địa chỉ CCTP",
    lnk_cctp: "Tài liệu CCTP ↗",
    yld_h: "Auto-Yield Pool trực tiếp (5.4% APY Testnet)",
    yld_sub: "Hợp đồng live",
    yld_lbl: "Trạng thái:",
    btn_yld_1: "1. Kết nối Pool",
    btn_yld_2: "2. Gửi 4 XLM",
    btn_yld_3: "3. Rút 4 XLM",
    i1_h3: "Passkey & Đồng hồ kế thừa",
    btn_reg_wa: "Đăng ký Passkey",
    btn_reg_soft: "P-256 nhanh",
    btn_ci_gasless: "Điểm danh (0 Gas)",
    lbl_inh_p: "Thời gian vắng mặt trước khi kích hoạt kế thừa",
    opt_i_demo: "Demo nhanh (12 ledgers · Veto 12 · Drip 24)",
    opt_i_14: "2 tuần (14 ngày · Veto 3 ngày)",
    opt_i_30: "1 tháng (30 ngày · Veto 7 ngày)",
    opt_i_90: "3 tháng (90 ngày · Veto 14 ngày)",
    opt_i_180: "6 tháng (180 ngày · Veto 21 ngày)",
    opt_i_365: "1 năm (365 ngày · Veto 30 ngày)",
    btn_save_sch: "Lưu chu kỳ",
    btn_abort_inh: "Hủy kế thừa khẩn",
    heir_h3: "Danh sách thừa kế riêng tư (Merkle SHA-256)",
    btn_add_heir: "+ Thêm người nhận",
    btn_commit_root: "Lưu Root",
    btn_dl_kit: "Tải .claimkit.json",
    i2_h3: "Watchdog 24/7 & Trình kiểm tra Hợp đồng",
    btn_reg_wd: "Đăng ký Watchdog 24/7",
    btn_ref_rel: "Làm mới Relayer",
    lbl_insp: "Kiểm tra Contract ID On-Chain",
    btn_insp: "Đọc Status()",
    vtx_h3: "Giao dịch Testnet đã xác minh",
    tab_swap: "Hoán đổi",
    tab_set: "Cài đặt",
    net_eyebrow: "Tổng tài sản",
    acct_standard_t: "Standard",
    acct_standard_p: "Chi tiêu hằng ngày · Mainnet & Testnet",
    acct_vault_t: "Quantum Vault",
    acct_vault_p: "Tiết kiệm hậu lượng tử · Protocol 30",
    acct_vault_note: "Được bảo vệ bằng ML-DSA-44 cùng hạn mức ngày và trần địa chỉ lạ theo từng tài sản khi bật Khiên.",
    chip_addr_g: "G…",
    chip_addr_c: "C…",
    btn_vault_ctrl: "Quản lý Khiên",
    btn_vault_yield: "Yield & Cầu nối",
    act_sub: "Nhóm theo ngày · Lịch sử tài khoản Horizon và sự kiện hợp đồng Quantum Vault.",
    act_f_all: "Tất cả",
    act_f_in: "Nhận",
    act_f_out: "Gửi",
    act_f_vault: "Vault",
    act_empty_t: "Chưa có hoạt động",
    act_empty_p: "Tải lịch sử on-chain để xem giao dịch gửi, nhận và lời gọi Quantum Vault được nhóm theo ngày.",
    act_empty_filter_p: "Không có hoạt động nào khớp bộ lọc này.",
    swap_h: "Hoán đổi",
    swap_net: "DEX Horizon · Testnet",
    swap_src_lbl: "Hoán đổi từ",
    swap_src_standard: "Standard",
    swap_src_vault: "Quantum Vault",
    swap_vault_note: "Hoán đổi từ Vault cần một entry point swap trong hợp đồng — hợp đồng hiện chỉ chuyển từng tài sản riêng lẻ on-chain. Hãy rút về Standard, hoán đổi tại đó, rồi nạp lại vào Vault.",
    btn_open_swap: "Mở Hoán đổi",
    dex_move_note: "Hoán đổi đã chuyển sang tab Hoán đổi, nơi bạn chọn được tài khoản Standard làm nguồn.",
    set_g_prefs: "Tùy chọn",
    set_lang_lbl: "Ngôn ngữ",
    set_lang_help: "Áp dụng cho web app và bản mobile.",
    set_ux_lbl: "Giao diện",
    set_ux_help: "Chế độ Đơn giản ẩn công cụ khôi phục, thẻ phụ và kế thừa.",
    set_ux_simple: "Đơn giản",
    set_ux_pro: "Chuyên sâu",
    set_net_lbl: "Mạng lưới",
    set_net_val: "Stellar Testnet · Protocol 30",
    set_g_security: "Bảo mật",
    set_shield_help: "Hạn mức ngày, trần địa chỉ lạ và danh bạ tin cậy.",
    set_rec_help: "Quorum guardian, xoay owner và Shamir / thẻ NFC.",
    set_wd_help: "Cảnh báo Watchdog, tình trạng relayer và trạng thái on-chain.",
    set_g_data: "Sao lưu & Khôi phục",
    set_backup_help: "Xuất bản snapshot .bellkey.json đã mã hóa của ví này.",
    set_restore_help: "Khôi phục từ snapshot — hộp chọn tệp nằm ở phần đầu ví.",
    set_g_danger: "Vùng nguy hiểm",
    set_danger_help: "Các thao tác này có hiệu lực on-chain ngay lập tức. Chỉ dùng khi bạn cho rằng ví đã bị xâm phạm.",
    nav_claim: "Cổng nhận thừa kế",
    nav_docs: "Tài liệu",
    travel_pill: "DU LỊCH",
    ps_h: "Giao dịch đang chờ (Cửa sổ hoàn tác)",
    btn_ps_undo: "Hoàn tác gửi",
    btn_ps_exec: "Thực thi ngay",
    swap_router_missing: "Quantum Vault chưa kết nối router hoán đổi.",
    swap_vault_legacy_p: "Quantum Vault này (C…) được triển khai trên phiên bản hợp đồng cũ (trước v4.5) không có set_swap_router / swap_vault. Ví cũ vẫn an toàn để rút tiền; hãy triển khai Quantum Vault v4.5 để dùng Vault Swap, Undo Send và Duress Key.",
    btn_connect_router: "Kết nối Swap Router",
    btn_upgrade_v45_vault: "Triển khai Quantum Vault v4.5",
    v45_vault_required: "Tính năng này cần Quantum Vault v4.5 trở lên (ví hiện tại là bản cũ trước v4.5). Hãy chuyển tiền ra hoặc triển khai Quantum Vault v4.5.",
    btn_swap_to_send: "Chuyển Vault → Standard (Gửi)",
    opt_cd_34560: "48 giờ (34,560 ledgers)",
    opt_cd_51840: "72 giờ (51,840 ledgers)",
    opt_cd_120960: "7 ngày (120,960 ledgers)",
    lbl_undo_delay: "Độ trễ Hoàn tác Gửi (On-Chain Undo Send)",
    opt_undo_0: "Tắt (Gửi ngay)",
    opt_undo_6: "30 giây (6 ledgers)",
    opt_undo_12: "1 phút (12 ledgers)",
    opt_undo_60: "5 phút (60 ledgers)",
    opt_undo_120: "10 phút (120 ledgers)",
    opt_undo_720: "Tối đa 1 giờ (720 ledgers)",
    btn_save_undo: "Lưu độ trễ Undo",
    travel_h: "Chế độ Du lịch (Hạ hạn mức tạm thời)",
    travel_desc: "Lưu ảnh chụp hạn mức hiện tại, siết hạn mức XLM/USDC và bật cửa sổ hoàn tác 1 phút khi di chuyển. Khôi phục chính xác bất cứ lúc nào.",
    travel_off_badge: "TẮT",
    lbl_travel_xlm: "Hạn mức XLM khi du lịch",
    lbl_travel_usdc: "Hạn mức USDC khi du lịch",
    btn_travel_on: "Bật Chế độ Du lịch",
    sc_prov_h: "Cấp Thẻ phụ AI Agent tùy chỉnh (MCP / x402)",
    sc_prov_desc: "Sinh khóa Ed25519 riêng chỉ dùng cho Agent. Khóa Owner/ML-DSA không bao giờ được đưa vào cấu hình MCP.",
    lbl_sc_label: "Tên Agent",
    lbl_sc_limit: "Hạn mức mỗi chu kỳ (XLM)",
    lbl_sc_window: "Chu kỳ (ledgers)",
    opt_sc_720: "1 giờ (720)",
    opt_sc_17280: "24 giờ (17,280)",
    opt_sc_120960: "7 ngày (120,960)",
    lbl_sc_merchant: "Merchant cho phép (G… hoặc C…)",
    btn_sc_provision: "Cấp Thẻ phụ Agent",
    btn_sc_copy_mcp: "Copy MCP Config JSON",
    sc_mcp_inc_sec: "Đính kèm secret agent vừa tạo vào MCP JSON (mặc định tắt để an toàn)",
    lbl_kit_pass: "Mã hóa ClaimKit theo từng người nhận (tối thiểu 6 ký tự)",
    btn_dl_kit_enc: "Tải Kit đã mã hóa",
    btn_open_claim_portal: "Mở Cổng nhận thừa kế ↗",
    duress_unset: "Duress: TẮT",
    pin_modal_t: "Mở khóa ví cục bộ",
    pin_modal_d: "Nhập mật khẩu / PIN cục bộ. Nhập Duress PIN sẽ mở ví mồi cô lập và khóa két on-chain ngầm.",
    btn_cancel: "Hủy",
    btn_unlock: "Mở khóa",
    btn_continue: "Tiếp tục",
  },
  en: {
    page_title: "Bell Wallet App — Smart Wallet on Stellar Protocol 30",
    back_home: "Homepage",
    decoy_title: "Personal Spending Wallet (Standard)",
    decoy_sub: "Available balance: 12.50 XLM · Standard account.",
    decoy_exit: "Sign out",
    hero_eyebrow: "STELLAR PROTOCOL 30 · TESTNET LIVE",
    hero_h: "Your Post-Quantum Stellar Wallet",
    hero_p: "Start in Standard Mode or activate ML-DSA-44 Quantum Shield anytime — with Passkey 0-gas sends, daily spending limits, 100% Fast Exit, and inheritance.",
    btn_create: "Create Wallet (30 XLM)",
    btn_pin_unlock: "Unlock Passcode / PIN",
    btn_export: "Backup Key",
    btn_import: "Restore .bellkey.json",
    ep1_t: "No seed phrase",
    ep1_p: "Sign everyday sends with Passkeys & 0 XLM gas.",
    ep2_t: "Quantum-safe vault",
    ep2_p: "Upgrade to ML-DSA-44 + daily caps in one click.",
    ep3_t: "100% self-custodial",
    ep3_p: "Memory-Hard 4MB + 600k PBKDF2 local encryption.",
    m_lbl1: "Wallet Contract",
    m_lbl2: "Mode & Quorum",
    m_lbl3: "Passkey & PIN",
    m_lbl4: "Inheritance / Yield",
    tab_home: "Overview",
    tab_shield: "Shield & Fast Exit",
    tab_rec: "Recovery & NFC",
    tab_sub: "Sub-Cards & DEX",
    tab_inh: "Inheritance & Watchdog",
    p1_h3: "Balance & Receive",
    lim_lbl: "Today's spending allowance",
    lim_sub: "Enable Quantum Shield to enforce daily and unknown-address caps.",
    qr_title: "Stellar SEP-7 Receive QR",
    btn_copy_addr: "Copy Address",
    btn_deposit: "+ Deposit 10 XLM",
    emg_lbl: "Emergency Controls",
    btn_panic: "Panic Freeze",
    btn_duress: "Duress Lock",
    btn_unfreeze: "Unfreeze (ML-DSA-44)",
    p2_h3: "Send & Pre-Flight Guard",
    lbl_send_to: "Recipient (G… or C…)",
    btn_scan_qr: "Scan QR",
    lbl_send_amt: "Amount (XLM)",
    btn_send_owner: "Send (Owner)",
    btn_send_passkey: "Send Passkey (0 Gas)",
    btn_send_pq: "PQ Vault Spend",
    pin_title: "Local Passcode / PIN & Duress Vault",
    pin_desc: "Encrypted locally with Memory-Hard 4MB + 600k PBKDF2-SHA256 & AES-256-GCM. Optional Duress PIN opens a 12.5 XLM decoy.",
    ph_pin_main: "Main PIN (6 digits)",
    ph_pin_duress: "Duress PIN (optional)",
    btn_save_pin: "Save Local PIN",
    btn_test_pin: "Test Unlock",
    log_h3: "On-Chain Activity",
    btn_load_hist: "Load Horizon History",
    s1_h3: "Quantum Shield & Trusted Contacts",
    lbl_cfg_limit: "Daily limit (XLM)",
    lbl_cfg_untrusted: "Unknown-address cap (XLM)",
    lbl_cfg_cd: "Fast-Exit Cooldown (without cold key)",
    opt_cd_4: "Quick Demo: 4 ledgers (~20 sec)",
    opt_cd_720: "Fast Production: 1 hour (720 ledgers)",
    opt_cd_4320: "High Safety: 6 hours (4,320 ledgers)",
    opt_cd_17280: "Maximum: 24 hours (17,280 ledgers)",
    btn_enable_shield: "Enable Quantum Shield",
    btn_update_limit: "Save Daily Limit",
    btn_set_untrusted: "Save Unknown Cap",
    btn_disable_shield: "Disable Shield",
    tc_title: "On-Chain Trusted Contacts",
    tc_desc: "Trusted addresses unlock your full daily limit; unknown addresses stay capped.",
    ph_trust_addr: "Trusted address G…",
    btn_add_trusted: "Add Trusted",
    btn_check_trusted: "Check Trust",
    s2_h3: "Fast 100% Full-Exit",
    s2_desc: "Automatically blocked under frozen/duress or 2-of-3 quorum. Auto-recalls Yield principal before sweeping 100%.",
    lbl_exit_to: "Safe destination address",
    pa_title: "Path A · Instant 2FA Exit (~5s)",
    pa_desc: "Owner / WebAuthn + ML-DSA-44 sweeps 100% of all assets in 1 ledger.",
    btn_instant_exit: "Exit 100% (Owner + ML-DSA)",
    btn_instant_exit_wa: "Exit 100% WebAuthn (0 Gas)",
    pb_title: "Path B · Cooldown + Watchdog Alert",
    btn_req_exit: "1. Request Exit",
    btn_cancel_exit: "Cancel Exit",
    btn_exec_exit: "2. Execute Exit",
    r1_h3: "2-of-3 Social Recovery Guardians",
    r1_desc: "Upgrade to 3 ML-DSA-44 Guardians (Device · NFC Card · Family). Rotating Owner requires 2 signatures plus timelock.",
    btn_up_2of3: "1. Upgrade to 2-of-3",
    btn_rec_prop: "2. G1 Propose Owner",
    btn_rec_app: "3. G2 Approve (2/2)",
    btn_rec_exec: "4. Execute Rotation",
    r2_h3: "Shamir 2-of-3 & NFC Cold Card",
    r2_desc: "Split your recovery key into 3 GF(256) shares (any 2 reconstruct; 1 reveals nothing). Supports direct Web NFC card write/read.",
    btn_sh_split: "Split 3 Shares",
    btn_sh_ver: "Verify Shares 1+3",
    btn_nfc_w: "Write Share #2 (NFC)",
    btn_nfc_r: "Read NFC",
    sc_h3: "Family & AI Agent Sub-Cards (x402)",
    sc_desc: "Issue budgeted sub-cards (2 XLM / window) with merchant whitelists. Run live HTTP 402 → subcard_pay → HTTP 200 settlement.",
    btn_x402: "Run Live x402 AI Agent",
    btn_sc_1: "1. Issue Card (2 XLM)",
    btn_sc_2: "2. Pay Approved (1 XLM)",
    btn_sc_3: "3. Test Unapproved",
    btn_sc_4: "4. Kill-Switch",
    dex_h3: "Cross-Chain Bridge & Auto-Yield",
    dex_title: "Stellar DEX Swap (1% Slippage Guard)",
    btn_dex_q: "Refresh Quote",
    btn_dex_s: "Swap DEX",
    br_title: "1-Step Cross-Chain Deposit (CCTP USDC)",
    btn_copy_br: "Copy CCTP Address",
    lnk_cctp: "CCTP Docs ↗",
    yld_h: "Live Soroban Auto-Yield Pool (5.4% APY Testnet)",
    yld_sub: "Deployed contract",
    yld_lbl: "Status:",
    btn_yld_1: "1. Connect Pool",
    btn_yld_2: "2. Deposit 4 XLM",
    btn_yld_3: "3. Recall 4 XLM",
    i1_h3: "Passkey & Inheritance Timer",
    btn_reg_wa: "Register Passkey",
    btn_reg_soft: "Quick P-256",
    btn_ci_gasless: "Check-In (0 Gas)",
    lbl_inh_p: "Inactivity window before inheritance activates",
    opt_i_demo: "Quick Demo (12 ledgers · Veto 12 · Drip 24)",
    opt_i_14: "2 weeks (14 days · Veto 3 days)",
    opt_i_30: "1 month (30 days · Veto 7 days)",
    opt_i_90: "3 months (90 days · Veto 14 days)",
    opt_i_180: "6 months (180 days · Veto 21 days)",
    opt_i_365: "1 year (365 days · Veto 30 days)",
    btn_save_sch: "Save Schedule",
    btn_abort_inh: "Abort Inheritance",
    heir_h3: "Private Heir List (Merkle SHA-256)",
    btn_add_heir: "+ Add Heir",
    btn_commit_root: "Commit Root",
    btn_dl_kit: "Download .claimkit.json",
    i2_h3: "24/7 Watchdog & Contract Inspector",
    btn_reg_wd: "Register Watchdog 24/7",
    btn_ref_rel: "Refresh Relayer",
    lbl_insp: "Inspect On-Chain Contract ID",
    btn_insp: "Read Status()",
    vtx_h3: "Verified Testnet Transactions",
    tab_swap: "Swap",
    tab_set: "Settings",
    net_eyebrow: "Net worth",
    acct_standard_t: "Standard",
    acct_standard_p: "Everyday spending · Mainnet & Testnet",
    acct_vault_t: "Quantum Vault",
    acct_vault_p: "Post-quantum savings · Protocol 30",
    acct_vault_note: "Protected by ML-DSA-44 with per-asset daily and unknown-recipient caps when the Shield is on.",
    chip_addr_g: "G…",
    chip_addr_c: "C…",
    btn_vault_ctrl: "Manage Shield",
    btn_vault_yield: "Yield & Bridge",
    act_sub: "Grouped by day · Horizon account history and Quantum Vault contract events.",
    act_f_all: "All",
    act_f_in: "Received",
    act_f_out: "Sent",
    act_f_vault: "Vault",
    act_empty_t: "No activity yet",
    act_empty_p: "Load on-chain history to see sends, receives and Quantum Vault calls grouped by day.",
    act_empty_filter_p: "No activity matches this filter.",
    swap_h: "Swap",
    swap_net: "Horizon DEX · Testnet",
    swap_src_lbl: "Swap from",
    swap_src_standard: "Standard",
    swap_src_vault: "Quantum Vault",
    swap_vault_note: "Vault swaps need a contract swap entry point — this contract only moves single assets on-chain. Withdraw to Standard, swap there, then deposit back.",
    btn_open_swap: "Open Swap",
    dex_move_note: "Swaps now live in the Swap tab, where you can pick the Standard account as the source.",
    set_g_prefs: "Preferences",
    set_lang_lbl: "Language",
    set_lang_help: "Applies to the web app and mobile build.",
    set_ux_lbl: "Interface",
    set_ux_help: "Simple hides recovery, sub-cards and inheritance tools.",
    set_ux_simple: "Simple",
    set_ux_pro: "Pro",
    set_net_lbl: "Network",
    set_net_val: "Stellar Testnet · Protocol 30",
    set_g_security: "Security",
    set_shield_help: "Daily caps, unknown-recipient limits and trusted addresses.",
    set_rec_help: "Guardian quorum, owner rotation and Shamir / NFC cold card.",
    set_wd_help: "Watchdog alerts, relayer health and on-chain status.",
    set_g_data: "Backup & Recovery",
    set_backup_help: "Export an encrypted .bellkey.json snapshot of this wallet.",
    set_restore_help: "Restore from a snapshot — the file picker lives in the wallet header.",
    set_g_danger: "Danger zone",
    set_danger_help: "These actions take effect on-chain immediately. Use them only if you believe the wallet is compromised.",
    nav_claim: "Claim Portal",
    nav_docs: "Docs",
    travel_pill: "TRAVEL",
    ps_h: "Pending Send (Undo Window Active)",
    btn_ps_undo: "Undo Send",
    btn_ps_exec: "Execute Now",
    swap_router_missing: "No swap router connected to this Quantum Vault yet.",
    swap_vault_legacy_p: "This Quantum Vault (C…) was deployed on an older contract version (pre-v4.5) without set_swap_router / swap_vault. Your existing vault stays safe for withdrawals; deploy a v4.5 Quantum Vault to use Vault Swap, Undo Send, and Duress Key.",
    btn_connect_router: "Connect Swap Router",
    btn_upgrade_v45_vault: "Deploy v4.5 Quantum Vault",
    v45_vault_required: "This feature requires a v4.5+ Quantum Vault (current vault is pre-v4.5). Move funds out or deploy a fresh v4.5 Quantum Vault.",
    btn_swap_to_send: "Move Vault → Standard (Send)",
    opt_cd_34560: "48 hours (34,560 ledgers)",
    opt_cd_51840: "72 hours (51,840 ledgers)",
    opt_cd_120960: "7 days (120,960 ledgers)",
    lbl_undo_delay: "On-Chain Undo Send Delay",
    opt_undo_0: "Off (Instant)",
    opt_undo_6: "30 sec (6 ledgers)",
    opt_undo_12: "1 min (12 ledgers)",
    opt_undo_60: "5 min (60 ledgers)",
    opt_undo_120: "10 min (120 ledgers)",
    opt_undo_720: "1 hour max (720 ledgers)",
    btn_save_undo: "Save Undo Delay",
    travel_h: "Travel Mode (Temporary Low Caps)",
    travel_desc: "Snapshot current daily caps, tighten XLM/USDC limits and enable a 1-minute undo delay while traveling. Restore exact pre-travel caps anytime.",
    travel_off_badge: "OFF",
    lbl_travel_xlm: "Travel XLM daily cap",
    lbl_travel_usdc: "Travel USDC daily cap",
    btn_travel_on: "Activate Travel Mode",
    sc_prov_h: "Provision Custom Agent Sub-Card (MCP / x402)",
    sc_prov_desc: "Generates a fresh scoped Ed25519 agent keypair. Owner/ML-DSA keys are never exported to MCP configs.",
    lbl_sc_label: "Agent Label",
    lbl_sc_limit: "Limit per Window (XLM)",
    lbl_sc_window: "Window (ledgers)",
    opt_sc_720: "1 hour (720)",
    opt_sc_17280: "24 hours (17,280)",
    opt_sc_120960: "7 days (120,960)",
    lbl_sc_merchant: "Allowed Merchant (G… or C…)",
    btn_sc_provision: "Issue Agent Sub-Card",
    btn_sc_copy_mcp: "Copy MCP Config JSON",
    sc_mcp_inc_sec: "Include just-created agent secret in copied MCP JSON (off by default for safety)",
    lbl_kit_pass: "Encrypt per-heir ClaimKit (min 6 chars)",
    btn_dl_kit_enc: "Download Encrypted Kit",
    btn_open_claim_portal: "Open Heir Claim Portal ↗",
    duress_unset: "Duress: OFF",
    pin_modal_t: "Unlock Local Vault",
    pin_modal_d: "Enter your local passcode / PIN. Entering your Duress PIN opens the isolated decoy wallet and silently locks the vault on-chain.",
    btn_cancel: "Cancel",
    btn_unlock: "Unlock",
    btn_continue: "Continue",
  },
};

export function applyAppLanguage(lang) {
  const code = lang === "vi" ? "vi" : "en";
  try { localStorage.setItem(LANG_KEY, code); } catch {}
  document.documentElement.lang = code;
  const dict = APP_I18N[code];
  if (dict.page_title) document.title = dict.page_title;

  document.querySelectorAll(".lang-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === code);
  });
  document.querySelectorAll("[data-i18n]").forEach((n) => {
    const v = dict[n.dataset.i18n];
    if (v) n.textContent = v;
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((n) => {
    const v = dict[n.dataset.i18nPh];
    if (v) n.placeholder = v;
  });
}

const initial = (typeof localStorage !== "undefined" && localStorage.getItem(LANG_KEY) === "vi") ? "vi" : "en";
document.querySelectorAll(".lang-btn").forEach((b) => {
  b.addEventListener("click", () => applyAppLanguage(b.dataset.lang));
});
applyAppLanguage(initial);

/* ==========================================================================
   v4.2 App view plumbing — presentation and state only.
   No quoting, signing, submitting or network I/O happens here; `web/wallet.js`
   stays the single owner of every transaction. These helpers only:
     1. #swap-account-seg : keep the Standard / Quantum Vault source selection,
        persist it under `bell_wallet_swap_from` and publish it on the
        `bell:swap-source` event for wallet.js to branch on.
     2. #activity-filter  : apply the active filter to a normalised feed
        (`.act-item[data-dir][data-src]`), collapse empty day groups and drive
        the #activity-empty state. Publishes `bell:activity-filter`.
     3. .set-nav[data-goto]: chevron rows jump to the tab that owns the control.
        .set-ux            : keep the in-page interface switch in sync.
   ========================================================================== */

const SWAP_FROM_KEY = "bell_wallet_swap_from";
const SWAP_SOURCES = ["standard", "vault"];

function emitAppEvent(name, detail) {
  try {
    document.dispatchEvent(new CustomEvent(name, { detail }));
  } catch (e) {
    /* CustomEvent unsupported — the persisted key below is the fallback. */
  }
}

function wireSwapSource() {
  const seg = document.getElementById("swap-account-seg");
  if (!seg) return;
  const buttons = Array.from(seg.querySelectorAll("[data-acct]"));
  if (!buttons.length) return;

  const apply = (from, silent) => {
    const btn = buttons.find((b) => b.dataset.acct === from);
    // A disabled source is refused, never silently swapped for Standard.
    if (!btn || btn.disabled) return false;
    buttons.forEach((b) => {
      const on = b === btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    try { localStorage.setItem(SWAP_FROM_KEY, from); } catch (e) {}
    if (!silent) emitAppEvent("bell:swap-source", { from });
    return true;
  };

  buttons.forEach((b) => {
    b.addEventListener("click", () => {
      if (b.disabled || b.getAttribute("aria-disabled") === "true") return;
      apply(b.dataset.acct, false);
    });
  });

  let stored = "";
  try { stored = localStorage.getItem(SWAP_FROM_KEY) || ""; } catch (e) {}
  if (!apply(SWAP_SOURCES.includes(stored) ? stored : "standard", true)) apply("standard", true);
}

function wireActivity() {
  const list = document.getElementById("activity-list");
  const filters = document.getElementById("activity-filter");
  const legacy = document.getElementById("wallet-log");
  const empty = document.getElementById("activity-empty");
  if (!list || !filters) return;

  const rows = () => Array.from(list.querySelectorAll(".act-item")).concat(
    Array.from(legacy ? legacy.children : []),
  );

  const matches = (row, filter) => {
    if (filter === "all") return true;
    const dir = row.dataset ? row.dataset.dir : "";
    const src = row.dataset ? row.dataset.src : "";
    if (filter === "in") return dir === "in" || dir === "self";
    if (filter === "out") return dir === "out";
    if (filter === "vault") return src === "vault";
    return true;
  };

  const collapseDays = () => {
    list.querySelectorAll(".act-day").forEach((day) => {
      let sib = day.nextElementSibling;
      let hasRow = false;
      while (sib && !sib.classList.contains("act-day")) {
        if (sib.classList.contains("act-item") && !sib.hidden) { hasRow = true; break; }
        sib = sib.nextElementSibling;
      }
      day.hidden = !hasRow;
    });
  };

  const apply = (filter) => {
    list.dataset.actFilter = filter;
    const all = rows();
    all.forEach((row) => {
      // Rows without the normalised model (legacy log lines) stay visible.
      const classified = row.classList.contains("act-item");
      row.hidden = classified ? !matches(row, filter) : false;
    });
    collapseDays();
    if (empty) {
      const visible = all.filter((r) => !r.hidden).length;
      empty.hidden = visible > 0;
      empty.classList.toggle("is-filtered", all.length > 0 && visible === 0);
    }
  };

  filters.querySelectorAll("[data-filter]").forEach((chip) => {
    chip.setAttribute("aria-pressed", chip.classList.contains("active") ? "true" : "false");
    chip.addEventListener("click", () => {
      filters.querySelectorAll("[data-filter]").forEach((c) => {
        const on = c === chip;
        c.classList.toggle("active", on);
        c.setAttribute("aria-pressed", on ? "true" : "false");
      });
      apply(chip.dataset.filter || "all");
      emitAppEvent("bell:activity-filter", { filter: chip.dataset.filter || "all" });
    });
  });

  if (legacy && typeof MutationObserver === "function") {
    new MutationObserver(() => apply(list.dataset.actFilter || "all"))
      .observe(legacy, { childList: true });
  }
  apply("all");
}

function wireSettingsRows() {
  // Chevron rows only make sense while the tab they point at is reachable
  // (web/wallet.js hides the Pro tabs in Simple mode). Read the tab's own
  // computed display: the whole dashboard may still be display:none on an
  // empty wallet, which must not hide rows permanently.
  const tabShown = (goto) => {
    const tab = document.querySelector(`.tab[data-tab="${goto}"]`);
    return !!tab && getComputedStyle(tab).display !== "none";
  };

  const syncGoto = () => {
    document.querySelectorAll("[data-goto]").forEach((row) => {
      row.hidden = !tabShown(row.dataset.goto);
    });
  };

  document.querySelectorAll("[data-goto]").forEach((row) => {
    row.addEventListener("click", () => {
      if (row.hidden || !tabShown(row.dataset.goto)) return;
      const tab = document.querySelector(`.tab[data-tab="${row.dataset.goto}"]`);
      if (tab) tab.click();
    });
  });

  const setUx = Array.from(document.querySelectorAll(".set-ux"));
  if (!setUx.length) return;
  const syncUx = (mode) => setUx.forEach((b) => b.classList.toggle("active", b.dataset.ux === mode));
  setUx.forEach((b) => b.addEventListener("click", () => {
    const target = document.getElementById(b.dataset.ux === "pro" ? "btn-ux-pro" : "btn-ux-simple");
    if (target) target.click();
    syncUx(b.dataset.ux);
    syncGoto();
  }));
  ["btn-ux-simple", "btn-ux-pro"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.addEventListener("click", () => {
      syncUx(id === "btn-ux-pro" ? "pro" : "simple");
      syncGoto();
    });
  });
  let mode = "simple";
  try { mode = localStorage.getItem("bell_wallet_ux_mode") || "simple"; } catch (e) {}
  syncUx(mode === "pro" ? "pro" : "simple");
  syncGoto();
  // wallet.js applies the stored Simple/Pro mode on its own import, which runs
  // after this module: re-sync once it has, and again after full load.
  setTimeout(syncGoto, 0);
  if (typeof window !== "undefined") window.addEventListener("load", syncGoto);
}

wireSwapSource();
wireActivity();
wireSettingsRows();
