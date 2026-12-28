// Bell Wallet v4.7.0 — Documentation Page (Zero CDN, Zero innerHTML, EN/VI parity)
import { WALLET_CONFIG } from "../config.js?v=4.7.0";

const el = (id) => document.getElementById(id);
const LANG_KEY = "bell_wallet_lang";
const EXPERT_CONTRACT = "https://stellar.expert/explorer/testnet/contract/";

const I18N = {
  vi: {
    page_title: "Bell Wallet v4.7.0 — Tài liệu",
    nav_home: "Trang chủ",
    nav_plugins: "Plugin Store",
    nav_scanner: "Quét ví",
    nav_claim: "Thừa kế",
    nav_cold: "Cold Signer",
    nav_x402: "x402",
    nav_docs: "Tài liệu",
    nav_cta: "Thêm vào Chrome",
    docs_crumb_home: "Bell Wallet",
    docs_crumb_cur: "Tài liệu",
    docs_kicker: "TÀI LIỆU · v4.7.0",
    docs_h1: "Tài liệu Bell Wallet",
    docs_lead: "Mọi thứ bạn cần để hiểu, sử dụng và tích hợp Bell Wallet v4.7.0 — ví Stellar tự quản kết hợp tài khoản Standard (G…) với Bell Vault OS (C…) dạng module trên Protocol 30.",
    docs_cta_app: "Mở Web App",
    docs_cta_dl: "Tải Extension (v4.7.0)",
    docs_cta_plugins: "Plugin Store",
    docs_cta_claim: "Cổng nhận thừa kế",
    docs_meta_ver_l: "Phiên bản",
    docs_meta_ver_v: "v4.7.0 · MV3 Extension",
    docs_meta_net_l: "Mạng",
    docs_meta_net_v: "Stellar Mainnet & Testnet",
    docs_meta_std_l: "Tiêu chuẩn",
    docs_meta_std_v: "BIP-39 · SEP-0005 · CAP-87",
    docs_meta_lang_l: "Ngôn ngữ",
    docs_meta_lang_v: "English · Tiếng Việt",
    docs_meta_vault_l: "Vault tham chiếu · Testnet",
    docs_meta_router_l: "Swap Router · Testnet",
    docs_search_ph: "Tìm trong tài liệu…",
    docs_search_aria: "Tìm trong tài liệu",
    docs_no_results: "Không có mục nào khớp từ khoá tìm kiếm.",
    docs_toc_label: "Trên trang này",
    toc_overview: "Tổng quan",
    toc_quickstart: "Bắt đầu nhanh",
    toc_modes: "Chế độ & Chuyển đổi",
    toc_activity: "Lịch sử giao dịch",
    toc_swap: "Vault Swap & DEX",
    toc_protection: "Undo Send, Duress & Du lịch",
    toc_legacy: "Bell Legacy & Người thừa kế",
    toc_passkey: "Passkey 0 Gas",
    toc_agent: "Agent Wallet",
    toc_vault_os: "Vault OS & Plugins",
    toc_security: "Kiến trúc bảo mật",
    vos_h2: "Bell Vault OS & Plugin dạng Module",
    vos_lead: "Song song với hợp đồng bell_wallet v4.7.0 (64,312 B), Bell Vault OS v1.1.0 cung cấp micro-kernel 33,576 B đã vá bảo mật cùng BellModuleRegistry với 8 module kiểm thử nội bộ (Gói A, B & C).",
    vos_th_mod: "Hợp đồng / Module",
    vos_th_size: "WASM",
    vos_th_id: "ID Testnet Live",
    vos_c1_t: "Agent Trust Protocol",
    vos_c1_p: "x402escrow v2 bổ sung ký quỹ Merchant Bond, phạt slash 20%, đồng thuận 2 Agent, Console trên Extension và tool MCP ATP.",
    vos_c2_t: "Gasless & Cold Signer",
    vos_c2_p: "Gas Sponsor hoàn phí relayer bằng USDC/XLM; Cold Signer PWA khoá connect-src 'none' offline; Pre-Sign Risk Radar cảnh báo trong approve.html.",
    vos_c3_t: "Money-Pipes, Recovery & Portals",
    vos_c3_p: "Chuyển tiền định kỳ permissionless, Social Recovery M-of-N kèm đóng băng khẩn cấp, Plugin Store (/wallet/plugins/) và Health Scanner (/wallet/scanner.html).",
    vos_btn_store: "Mở Plugin Store →",
    vos_btn_scan: "Mở Health Scanner →",
    vos_btn_cold: "Mở Cold Signer ↗",
    cl_470_t: "Bell Vault OS v1.0, Gói A/B/C & Nâng cấp toàn bộ Website",
    cl_470_p: "Ra mắt micro-kernel BellVaultOs v1.1.0 (33.5 KB), 8 plugin kiểm thử nội bộ trên BellModuleRegistry (ATP Escrow v2 slash 20%, Gas Sponsor, Money-Pipes, Social Recovery v2), Air-Gapped Cold Signer PWA (QR động bcs2:), Pre-Sign Risk Radar, Plugin Store và Quantum Health Scanner. Đồng bộ toàn bộ portal lên v4.7.0.",
    toc_developers: "Tích hợp cho Dev",
    toc_reference: "Hợp đồng & Tham chiếu",
    toc_faq: "FAQ & Xử lý sự cố",
    toc_changelog: "Lịch sử phiên bản",
    docs_side_h: "Mã nguồn mở & đã kiểm chứng",
    docs_side_p: "Mã nguồn, báo cáo kiểm toán, chứng thực SEP-55 và báo lỗi đều ở trên GitHub.",
    docs_side_link: "github.com/JustinX2016/bell-wallet ↗",
    ov_h2: "Bell Wallet là gì?",
    ov_lead: "Bell Wallet là ví Stellar tự quản 100% xây quanh một cụm 12 từ BIP-39 duy nhất. Bạn sở hữu hai tài khoản từ cùng một hạt giống: tài khoản Standard (G…) dùng được mọi nơi ngay hôm nay, và Quantum Vault (C…) tùy chọn bổ sung chữ ký hậu lượng tử cùng các quy tắc chi tiêu on-chain.",
    ov_flow_seed_tag: "MỘT CỤM KHÔI PHỤC",
    ov_flow_seed_t: "12 từ BIP-39 / SEP-0005",
    ov_flow_seed_p: "Tự động khôi phục tất định cả khoá Standard lẫn hợp đồng Quantum Vault.",
    ov_flow_std_tag: "TÀI KHOẢN HẰNG NGÀY",
    ov_flow_std_t: "Standard (G…)",
    ov_flow_std_p: "Mainnet & Testnet · khởi tạo tức thì · nạp CEX & dApp Freighter · Swap 1 TX trên Horizon.",
    ov_flow_vlt_tag: "KÉT BẢO VỆ",
    ov_flow_vlt_t: "Quantum Vault (C…)",
    ov_flow_vlt_p: "Protocol 30 · ML-DSA-44 · hạn mức theo tài sản · Vault Swap · Undo Send · Legacy · Passkey.",
    ov_c1_tag: "TẦNG 1 · STANDARD",
    ov_c1_t: "Standard (G…)",
    ov_c1_p: "Tài khoản Stellar SEP-0005 tiêu chuẩn tạo trong khoảng một giây với 0 giao dịch on-chain. Dùng cho thanh toán hằng ngày, nạp từ sàn và mọi dApp tương thích Freighter.",
    ov_c2_tag: "TẦNG 2 · QUANTUM VAULT",
    ov_c2_t: "Quantum Vault (C…)",
    ov_c2_p: "Hợp đồng thông minh Soroban với chữ ký CAP-87 ML-DSA-44 gốc, hạn mức XLM và USDC tách riêng, danh bạ tin cậy và năm chốt bảo mật on-chain.",
    ov_c3_tag: "TẦNG 3 · COLD-PQ",
    ov_c3_t: "Chế độ Cold-PQ",
    ov_c3_p: "Chế độ gia cố tùy chọn loại hẳn khoá bí mật ML-DSA-44 và cụm 12 từ khỏi trình duyệt, chỉ giữ khoá công khai để theo dõi trực tuyến.",
    ov_tbl_feat: "Thuộc tính",
    ov_tbl_val: "Chi tiết",
    ov_sp1_k: "Phiên bản",
    ov_sp1_v: "v4.5.1 — Extension Chrome/Brave/Edge MV3, Offline Claim Portal, hợp đồng Protocol 30",
    ov_sp2_k: "Mạng",
    ov_sp2_v: "Stellar Mainnet & Testnet (CAP-87 ML-DSA-44 chạy trên Protocol 30 Testnet Preview)",
    ov_sp3_k: "Tài sản",
    ov_sp3_v: "XLM gốc và USDC (Circle USDC trên Testnet) với hạn mức riêng từng tài sản",
    ov_sp4_k: "Tiêu chuẩn",
    ov_sp4_v: "BIP-39, SEP-0005, SEP-0053, SEP-55, CAP-51, CAP-87, CAP-46",
    ov_sp5_k: "Bề mặt sản phẩm",
    ov_sp5_v: "Browser Extension, Claim Portal, Cổng nhận thừa kế, Passkey Bridge 0 Gas, Agent Wallet (MCP)",
    ov_sp6_k: "Quyền lưu ký",
    ov_sp6_v: "Tự quản 100% — khoá ở lại thiết bị; không tracker, không mã nguồn từ xa, không CDN ngoài",
    ov_note_t: "Mainnet và Protocol 30 Testnet",
    ov_note_p: "Standard (G…) giao dịch trực tiếp trên Stellar Mainnet và Testnet ngay hôm nay. Quantum Vault (C…) phụ thuộc xác thực ML-DSA-44 gốc CAP-87 có trên Stellar Protocol 30 Testnet Preview. Ví luôn kiểm tra mạng hỗ trợ trước mọi thao tác vault.",
    qs_h2: "Bắt đầu nhanh",
    qs_lead: "Chọn bề mặt phù hợp với cách bạn làm việc. Mọi nền tảng dùng chung một cụm 12 từ, chung định dạng sao lưu mã hoá .bellkey.json v3 và kết nối trực tiếp Stellar RPC.",
    qs_ext_tag: "CHỦ LỰC · MV3",
    qs_ext_t: "Extension trình duyệt",
    qs_ext_p: "Extension Chrome, Brave hoặc Edge Manifest V3 (v4.5.1). Cung cấp window.bellWallet và shim Freighter không đè lên ví đã cài cho dApp Stellar.",
    qs_ext_s1: "Tải file zip v4.5.1 và giải nén vào thư mục cố định.",
    qs_ext_s2: "Mở chrome://extensions và bật Developer mode.",
    qs_ext_s3: "Bấm Load unpacked rồi chọn thư mục vừa giải nén.",
    qs_web_tag: "THỪA KẾ & PASSKEY",
    qs_web_t: "Cổng Web hỗ trợ",
    qs_web_p: "Không cần ứng dụng ví web riêng — dùng trực tiếp Cổng Nhận Thừa Kế Bell Legacy và Cầu nối Passkey 0-Gas song song với Chrome Extension.",
    qs_web_btn: "Mở Cổng Thừa Kế →",
    qs_restore_t: "Tạo, sao lưu & khôi phục",
    qs_restore_p: "Tạo cụm 12 từ BIP-39 mới (có bước xác nhận 2 từ bắt buộc) hoặc khôi phục ví từ 12 từ hay file .bellkey.json v3 hợp nhất.",
    qs_restore_li1: "Một cụm 12 từ suy ra khoá Ed25519 Standard (G…), hạt giống lượng tử ML-DSA-44 và salt vault tất định.",
    qs_restore_li2: "Khi khôi phục 12 từ, ví tự tìm lại cả Standard (G…) lẫn Quantum Vault (C…) nhờ dự đoán contract ID ngoại tuyến và quét on-chain.",
    qs_restore_li3: "Két cục bộ và file .bellkey.json mã hoá bằng Memory-Hard 4 MB ROMix + 600.000 vòng PBKDF2-SHA256 + AES-256-GCM (ràng buộc AAD) và vẫn giải mã được bản sao lưu cũ.",
    qs_first_t: "Năm phút đầu tiên",
    qs_st1: "Tạo ví mới hoặc khôi phục; chọn Mainnet hoặc Testnet trên nút mạng.",
    qs_st2: "Trên Testnet, bấm nút Faucet để nạp XLM thử nghiệm qua Friendbot vào Standard (G…).",
    qs_st3: "Nhận hoặc nạp XLM và USDC vào Standard (G…); gửi tiền hoặc swap qua Horizon DEX.",
    qs_st4: "Khi số dư lớn lên, kích hoạt Quantum Vault (C…) trong 1 giao dịch và nạp tiền từ Standard.",
    qs_update_t: "Cập nhật Extension an toàn",
    qs_update_p: "Để nâng cấp từ bản cũ (v4.4 trở về trước), ghi đè file vào đúng thư mục extension đang dùng rồi bấm Reload trên chrome://extensions. Cách này giữ nguyên Extension ID và toàn bộ két mã hoá cùng cài đặt cục bộ.",
    md_h2: "Chế độ & Chuyển đổi",
    md_lead: "Mỗi ví đều có hai tài khoản bổ trợ nhau. Chuyển qua lại giữa Standard (G…) và Quantum Vault (C…) bất cứ lúc nào ở màn hình Home — lệnh Gửi và Swap sẽ tự dùng tài khoản đang chọn làm nguồn.",
    md_th_cap: "Tính năng",
    md_th_std: "Standard (G…)",
    md_th_vlt: "Quantum Vault (C…)",
    md_r1_k: "Địa chỉ & khoá",
    md_r1_a: "Tài khoản Ed25519 chuẩn (SEP-0005); khoá nóng trên Mainnet & Testnet.",
    md_r1_b: "Mã hợp đồng Soroban (C…); chủ sở hữu Ed25519 + CAP-87 ML-DSA-44 + Passkey tùy chọn.",
    md_r2_k: "Kích hoạt",
    md_r2_a: "Tức thì — sẵn sàng sau khoảng một giây, 0 giao dịch on-chain.",
    md_r2_b: "Một giao dịch init_shielded dùng salt hợp đồng tất định; vault v4.5 mới tự gắn swap router.",
    md_r3_k: "Ký giao dịch",
    md_r3_a: "Chữ ký Ed25519 từ khoá mã hoá cục bộ.",
    md_r3_b: "Xác thực hậu lượng tử ML-DSA-44, Passkey P-256 0 Gas kèm cờ UV, hoặc đồng thuận 2-of-3 Guardians.",
    md_r4_k: "Kiểm soát chi tiêu",
    md_r4_a: "Khoá nóng ký toàn quyền; phù hợp số dư nhỏ chi tiêu hằng ngày.",
    md_r4_b: "Hạn mức ngày riêng từng tài sản, trần địa chỉ lạ, danh bạ tin cậy, Undo Send, Panic Freeze, Duress lock và sàn rút nhanh 24 giờ.",
    md_r5_k: "Swap & tính năng",
    md_r5_a: "Horizon DEX 1 TX (XLM ⇄ USDC) tự tạo trustline USDC.",
    md_r5_b: "Vault Swap nguyên tử qua BellSwapRouter, Undo Send on-chain, Bell Legacy và thẻ phụ Agent Sub-Card.",
    md_r6_k: "Phù hợp cho",
    md_r6_a: "Nạp CEX, dApp tương thích Freighter, chi tiêu hằng ngày.",
    md_r6_b: "Tiền tiết kiệm dài hạn được bảo vệ bằng quy tắc on-chain và chữ ký hậu lượng tử.",
    md_switch_t: "Cách chuyển tài khoản",
    md_sw1: "Ở màn hình Home của Extension, dùng nút gạt Standard ↔ Quantum Vault để đổi chế độ xem. Ở Web App, dùng hai thẻ tài khoản.",
    md_sw2: "Tài khoản đang chọn trở thành nguồn mặc định cho Gửi và Swap; số dư và địa chỉ của nó hiển thị ở đầu.",
    md_sw3: "Deposit chuyển tiền từ Standard (G…) vào Vault (C…); muốn đưa ngược lại hãy gửi từ Vault về Standard. Swap cũng có thể thực hiện trực tiếp từ Vault khi bật nguồn Vault.",
    md_det_t: "Suy diễn & khôi phục vault tất định",
    md_det_code_h: "Salt hợp đồng tất định (v4)",
    md_det_li1: "Khôi phục 12 từ sẽ dự đoán contract ID của Quantum Vault ngay cả khi ngoại tuyến — không cần chép tay mã hợp đồng.",
    md_det_li2: "Nhiều vault được suy ra bằng cách tăng vaultIndex (0, 1, 2, …).",
    md_det_li3: "Sau khi khôi phục, ví so dấu vân tay khoá cục bộ với mldsa_pk_hash trên hợp đồng và cảnh báo ngay nếu khoá đã bị xoay.",
    md_legacy_t: "Vault đời cũ (tạo trước v4.5)",
    md_legacy_p: "Hợp đồng vault cũ không có trường swap_router_set trong status(), nên các lệnh như set_swap_router hay Undo Send sẽ lỗi thiếu giá trị VM. Từ v4.5.1, ví tự phát hiện vault cũ (isV45VaultStatus) và đề nghị nâng cấp không phá dữ liệu: triển khai vault v4.5 mới ở vaultIndex + 1, khởi tạo khiên và gắn swap router trong khi vault cũ cùng tài sản vẫn nguyên vẹn.",
    md_cold_t: "Chế độ Cold-PQ",
    md_cold_p: "Bật trong phần Cài đặt, Cold-PQ loại cả khoá bí mật ML-DSA-44 lẫn cụm 12 từ khỏi bộ nhớ trình duyệt sau khi bạn đã sao lưu cụm từ hoặc .bellkey.json. Trình duyệt chỉ giữ khoá công khai để theo dõi.",
    md_cold_li1: "Mọi giao dịch vượt hạn mức hoặc đổi chính sách đều cần bản sao lưu .bellkey.json ngoại tuyến.",
    md_cold_li2: "Dù mã độc trình duyệt lấy được khoá nóng Standard, tiền trong vault vẫn bị khóa trong hạn mức ngày và sàn rút nhanh 24 giờ.",
    ac_h2: "Lịch sử & Activity",
    ac_lead: "Tab Activity hiển thị lịch sử on-chain thật trực tiếp từ Horizon và Soroban RPC — không phụ thuộc Relayer — và từ v4.5.1 mọi giao dịch mới xuất hiện ngay kèm số tiền chính xác.",
    ac_f1_tag: "RPC + HORIZON TRỰC TIẾP",
    ac_f1_t: "Quét event ưu tiên gần nhất",
    ac_f1_p: "getDirectActivity gọi getEvents theo các cửa sổ ledger gần nhất (2000, 6000, 14000) với tối đa hai lần nối cursor, lọc trùng theo hash giao dịch, topic và ledger, và luôn ưu tiên topic giàu thông tin nhất khi một giao dịch phát nhiều event.",
    ac_f2_tag: "BALANCE CHANGES",
    ac_f2_t: "Số tiền & đối tác thật",
    ac_f2_p: "Các bản ghi invoke_host_function của Horizon được phân tích qua asset_balance_changes nên nạp, gửi, nhận và Vault Swap hiển thị đúng tài sản, số tiền và chiều giao dịch.",
    ac_f3_tag: "LƯU PHIÊN GIAO DỊCH",
    ac_f3_t: "Hiển thị tức thì",
    ac_f3_p: "Sau khi bạn gửi giao dịch, Extension lưu tối đa 25 mục gần nhất vào chrome.storage.session và Web App giữ trong state.sessionTxs, rồi gộp với event on-chain mà không ghi đè dữ liệu chi tiết.",
    ac_f4_tag: "DÒNG GỌN GÀNG",
    ac_f4_t: "Lọc nhiễu & an toàn ví mồi",
    ac_f4_p: "Các bản ghi trustline rỗng bị ẩn, còn thao tác vault thật và giao dịch trong phiên luôn hiển thị. Ở chế độ ví mồi Duress, toàn bộ lịch sử và mã giao dịch thật được xóa khỏi giao diện.",
    ac_demo_1_t: "Nạp vào Vault",
    ac_demo_1_s: "25.00 XLM · Standard → Quantum Vault",
    ac_demo_2_t: "Vault Swap qua BellSwapRouter",
    ac_demo_2_s: "10.00 XLM → 1.8132217 USDC · không để lại allowance",
    ac_demo_3_t: "Pending Send · Cửa sổ Undo",
    ac_demo_3_s: "1.00 XLM chờ gửi · hủy trước ledger hạn chót",
    sw_h2: "Vault Swap & Stellar DEX",
    sw_lead: "Đổi XLM và USDC từ cả hai tài khoản. Standard dùng Horizon DEX gốc của Stellar; Quantum Vault giao dịch nguyên tử với router AMM tích-hằng-số và không để lại allowance token.",
    sw_a_tag: "STANDARD (G…)",
    sw_a_t: "Horizon DEX Swap 1 TX",
    sw_a_p: "Hoàn tất trong một giao dịch path-payment trên Horizon. Nếu chưa có trustline USDC, ví sẽ tự tạo trước khi đổi.",
    sw_a_li1: "Báo giá trực tiếp từ Stellar Horizon",
    sw_a_li2: "Chạy trên cả Mainnet lẫn Testnet, không phụ thuộc Relayer",
    sw_b_tag: "QUANTUM VAULT (C…)",
    sw_b_t: "Vault Swap nguyên tử",
    sw_b_p: "Vault gọi swap_vault để đổi trực tiếp từ số dư của mình qua BellSwapRouter — AMM tích-hằng-số — mà không để sót phê duyệt nào.",
    sw_b_li1: "Không có allowance tồn đọng (authorize_token_transfer) và có đối chiếu biến động số dư sau swap",
    sw_b_li2: "Bắt buộc min_out và deadline_ledger để chống trượt giá và báo giá cũ",
    sw_b_li3: "Thực thi Panic Freeze, hạn mức ngày, đặt trước PendingSend và 2FA Passkey khi chính sách yêu cầu",
    sw_b_li4: "Vault v4.5 mới tự gắn swap router; vault đời cũ hiện lời nhắc nâng cấp",
    sw_live_tag: "THANH KHOẢN TESTNET TRỰC TIẾP",
    sw_live_res_k: "Dự trữ pool",
    sw_live_q1_k: "10 XLM → USDC",
    sw_live_q2_k: "1 USDC → XLM",
    sw_live_fee_k: "Phí pool",
    sw_live_p: "BellSwapRouter trên Testnet đã được nạp 100 XLM và 20 USDC từ v4.5.1 để báo giá và swap hoạt động ngay. Dự trữ thay đổi theo giao dịch.",
    sw_code_h: "swap_vault (lời gọi hợp đồng Soroban)",
    sw_note_t: "Vault Swap báo “Chưa kết nối swap router”?",
    sw_note_p: "Nếu Quantum Vault của bạn tạo trước v4.5.0, hãy nâng cấp trước bằng lời nhắc Nâng cấp Vault đời cũ (không phá dữ liệu). Trên vault v4.5+, chỉ cần bấm Kết nối Swap Router để gắn router Testnet đang chạy.",
    pr_h2: "Undo Send, Duress & Chế độ Du lịch",
    pr_lead: "Các công tắc an toàn on-chain bảo vệ bạn trước, trong và sau khi bị xâm nhập — do hợp đồng Quantum Vault thực thi chứ không chỉ ở giao diện.",
    pr_undo_tag: "UNDO SEND ON-CHAIN",
    pr_undo_t: "Cửa sổ PendingSend cấu hình được",
    pr_undo_p: "Đặt độ trễ hủy từ 0 tới 720 ledger (khoảng một giờ). Lệnh gửi đang chờ sẽ giữ chỗ tiền trên mọi đường chi tiêu cho tới khi thực thi hoặc bị hủy.",
    pr_undo_li1: "Hủy hoặc thực thi ngay mọi lệnh đang chờ trước ledger hạn chót",
    pr_undo_li2: "Phần tiền giữ chỗ được tính cả ở chế độ Shield lẫn Standard và trong ngữ cảnh CAP-46",
    pr_undo_li3: "Tự dọn khi Panic Freeze, Duress lock, tắt khiên hoặc rút toàn bộ tức thì",
    pr_panic_tag: "BW-01 · PANIC FREEZE",
    pr_panic_t: "Khóa khẩn cấp mọi dòng tiền ra",
    pr_panic_p: "Panic Freeze chặn toàn bộ dòng tiền rời hợp đồng — kể cả rút toàn bộ tức thì — cho tới khi được mở bằng chữ ký ML-DSA-44 hợp lệ.",
    pr_panic_li1: "Bảo vệ lệnh gửi, thanh toán Sub-Card, swap và rút nhanh",
    pr_panic_li2: "Mở khóa cần unfreeze_pq với chữ ký hậu lượng tử hợp lệ",
    pr_duress_tag: "CHỐI BỎ HỢP LÝ",
    pr_duress_t: "Mã Duress PIN & Duress Key không đặc quyền",
    pr_duress_p: "Bật một mã Duress PIN riêng: mở ví bằng mã này sẽ vào ví mồi Standard vô hại chứa 0 bí mật thật, còn Duress Key on-chain không đặc quyền có thể khóa két kể cả khi đang bật 2-of-3 Guardians.",
    pr_duress_li1: "Ngăn ví mồi không bao giờ lưu khoá chủ, ML-DSA-44 hay seed — và không lưu hash của mã duress trong storage",
    pr_duress_li2: "Duress Key chỉ có quyền khóa (duress_lock_by_key), không bao giờ chuyển được tiền",
    pr_duress_li3: "Chế độ ví mồi xóa mọi số dư, cài đặt và lịch sử thật khỏi mọi màn hình",
    pr_travel_tag: "GIỚI HẠN TẠM THỜI",
    pr_travel_t: "Chế độ Du lịch (Travel Mode)",
    pr_travel_p: "Trước chuyến đi, bật Travel Mode để tạm hạ hạn mức ngày XLM và USDC và bật độ trễ undo ngắn. Hạn mức trước chuyến đi được chụp nguyên trạng và khôi phục bằng một chạm.",
    pr_travel_li1: "Chỉ hạ hạn mức hiện có — không bao giờ tự tăng",
    pr_travel_li2: "Khôi phục chính xác cả hai hạn mức khi trở về",
    pr_guard_t: "Chốt bảo vệ luôn bật",
    pr_guard_p: "Mọi thao tác vault cũng phải qua sàn thời gian chờ rút nhanh tối thiểu 24 giờ (17.280 ledger) và khi bật 2-of-3 Guardians, require_solo() chặn mọi đường tắt bằng một khoá.",
    lg_h2: "Bell Legacy & Cổng nhận thừa kế",
    lg_lead: "Lập kế hoạch thừa kế on-chain ngay trong Quantum Vault và gửi mỗi người thừa kế một file .claimkit.json mã hoá có thể mang theo, nhận thừa kế từ bất kỳ thiết bị nào — không cần cài Bell Wallet.",
    lg_s1: "Lập kế hoạch: chọn người thừa kế, chia share_bps tổng cộng 10.000 điểm cơ bản và tùy chọn đặt nhịp check-in cùng thời gian chờ khôi phục.",
    lg_s2: "Neo on-chain: set_heir_root lưu gốc Merkle lên hợp đồng; ví tạo bằng chứng Merkle cho từng người thừa kế ở máy.",
    lg_s3: "Xuất gói: tải file .claimkit.json riêng cho từng người thừa kế, tùy chọn bảo vệ bằng mật khẩu với bell-claimkit-enc-v1 (AES-256-GCM + KDF v2, mật khẩu ≥ 6 ký tự).",
    lg_s4: "Nhận thừa kế: người thừa kế mở Cổng độc lập, kiểm chứng Merkle trực tiếp với hợp đồng, thu hồi yield nếu có rồi claim hoặc rút phần đã vest.",
    lg_kit_tag: ".CLAIMKIT.JSON MÃ HOÁ",
    lg_kit_t: "ClaimKit ràng buộc AAD",
    lg_kit_p: "ClaimKit mã hoá gắn ciphertext với cả walletId lẫn Merkle root qua AES-GCM AAD, nên sửa bất kỳ trường nào cũng làm giải mã thất bại. Gói dạng văn bản thuần vẫn được hỗ trợ.",
    lg_portal_tag: "CỔNG KHÔNG NIỀM TIN",
    lg_portal_t: "Cổng nhận thừa kế độc lập",
    lg_portal_p: "Cổng nhận thừa kế chạy hoàn toàn trong trình duyệt, không CDN ngoài và không innerHTML. File không rời khỏi thiết bị và khoá khẩn cấp (S…) chỉ nằm trong RAM.",
    lg_portal_btn: "Mở Cổng nhận thừa kế →",
    pk_h2: "Passkey Signer 0 Gas",
    pk_lead: "Dùng passkey tích hợp trên thiết bị (FIDO2 P-256 / WebAuthn) để duyệt chuyển tiền vault và check-in mà không tốn gas XLM hay lộ khoá chủ.",
    pk_f1_tag: "CAP-51 + UV",
    pk_f1_t: "Xác thực gắn phần cứng",
    pk_f1_p: "Hợp đồng yêu cầu cả cờ Hiện diện (UP) lẫn Xác thực (UV): (flags & 0x05) == 0x05. Khi đăng ký, ví chạy Proof-of-Possession WebCrypto cục bộ trước khi gửi set_passkey.",
    pk_f2_tag: "CẦU RAM-ONLY",
    pk_f2_t: "Passkey Bridge tạm thời",
    pk_f2_p: "Passkey Bridge (p.html) giữ phiên trong RAM với TTL 3 phút, session ID 128-bit, token riêng cho người tạo hủy và giới hạn 429. Thông tin passkey và sinh trắc học không bao giờ rời thiết bị.",
    pk_f3_tag: "POLLING NỀN",
    pk_f3_t: "Duyệt nền từ service worker",
    pk_f3_p: "Trong Extension, quá trình chờ passkey chạy ở background service worker (EXT_PASSKEY_START) nên duyệt bằng Bluetooth/IPhone lân cận vẫn hoạt động dù popup đã đóng.",
    pk_f4_tag: "CHÍNH SÁCH ON-CHAIN",
    pk_f4_t: "Chính sách 2FA Passkey",
    pk_f4_p: "Đặt chính sách passkey on-chain để bắt buộc passkey liên kết cho các thao tác nhạy cảm như Vault Swap (ACT_PASSKEY_SWAP); hạn mức ngày và trần theo tài sản vẫn áp dụng chồng lên.",
    pk_note_t: "Ràng buộc tên miền đã xác minh",
    pk_note_p: "Chữ ký WebAuthn được đối chiếu rpIdHash của bell.astroteam.site và origin chính xác https://bell.astroteam.site; mọi cờ crossOrigin khác false đều bị từ chối.",
    pk_btn: "Mở Passkey Bridge 0 Gas →",
    ag_h2: "Bell Agent Wallet (x402 + MCP)",
    ag_lead: "Cấp cho AI Agent một thẻ chi tiêu on-chain có giới hạn thay vì đưa khoá riêng. Bell Agent Wallet kết hợp Sub-Card giới hạn trên Quantum Vault với MCP stdio server và middleware thanh toán HTTP 402.",
    ag_c1_tag: "SUB-CARD ON-CHAIN",
    ag_c1_t: "Sub-Card có giới hạn",
    ag_c1_p: "set_subcard cấp khoá riêng cho agent kèm hạn mức từng tài sản, danh sách merchant được phép và khung thời gian. subcard_pay thanh toán on-chain, revoke_subcard thu hồi tức thì.",
    ag_c2_tag: "MCP STDIO SERVER",
    ag_c2_t: "Bộ công cụ MCP cho Agent",
    ag_c2_p: "packages/bell-agent-mcp cung cấp công cụ MCP bell_agent_status, bell_agent_pay_subcard, bell_agent_fetch_x402 và bell_agent_mcp_config, tương thích giao thức MCP 2024-11-05 và 2025-03-26.",
    ag_c3_tag: "MIDDLEWARE X402",
    ag_c3_t: "API trả phí HTTP 402",
    ag_c3_p: "API trả phí trả về HTTP 402 kèm điều kiện thanh toán; agent trả qua subcard_pay rồi thử lại với X-Payment-Tx. Bên bán dùng khóa nguyên tử, chặn phát lại bằng HTTP 409 và tránh tính trùng CAP-67 classic + SAC.",
    ag_code_h: "Bắt đầu nhanh Agent Wallet",
    ag_li1: "Tiến trình agent chỉ giữ khoá Sub-Card giới hạn — không bao giờ có khoá chủ vault hay khoá ML-DSA-44.",
    ag_li2: "Kiểm tra số chặt chẽ, đối chiếu mạng và resolve contract tài sản sớm trước mọi giao dịch.",
    ag_li3: "Trạng thái chi tiêu tạm lưu nguyên tử để tránh cửa sổ double-spend cũ.",
    se_h2: "Kiến trúc bảo mật",
    se_lead: "Bảo vệ được xếp lớp từ hợp đồng Soroban lên giao diện trình duyệt. Mọi thao tác Quantum Vault phải vượt qua năm chốt on-chain; chỉ cần một chốt không đạt, giao dịch hoàn nguyên và không có tiền nào rời két.",
    se_g1_t: "Chữ ký hậu lượng tử (CAP-87)",
    se_g1_p: "Ngữ cảnh tách biệt ràng buộc mạng, mã hợp đồng, hành động và nonce để chống phát lại xuyên chuỗi, kèm phát hiện mldsa_pk_hash lạc hậu trên hợp đồng.",
    se_g2_t: "WebAuthn P-256 + cờ UV (CAP-51)",
    se_g2_p: "Bắt buộc cả cờ UP và UV trực tiếp trên hợp đồng, kết hợp Proof-of-Possession WebCrypto cục bộ trước khi đăng ký.",
    se_g3_t: "Khóa Đóng Băng khẩn cấp (BW-01)",
    se_g3_p: "Chặn mọi dòng tiền rời hợp đồng — kể cả rút toàn bộ tức thì — cho tới khi mở bằng chữ ký ML-DSA-44 đã xác thực.",
    se_g4_t: "Hạn mức theo tài sản & trần ví lạ (BW-07)",
    se_g4_p: "Hạn mức ngày và trần địa chỉ lạ tách riêng cho XLM và USDC nên hạn mức XLM không bao giờ mở khoá chi tiêu USDC. Xoá liên hệ tin cậy sẽ thu hồi quyền trên hợp đồng.",
    se_g5_t: "Sàn chờ 24h & quorum 2-of-3 (BW-02)",
    se_g5_p: "Lệnh rút nhanh hẹn giờ bắt buộc tối thiểu 17.280 ledger (~24 giờ), và require_solo() chặn mọi đường tắt 1 khoá khi bật Guardians 2-of-3.",
    se_c1_tag: "MÃ HÓA CỤC BỘ",
    se_c1_t: "Két cục bộ gia cố",
    se_c1_p: "Bản chụp két và .bellkey.json v3 dùng Memory-Hard 4 MB ROMix + 600.000 vòng PBKDF2-SHA256 + AES-256-GCM ràng buộc AAD. Bản sao lưu mã hoá cũ v1/v2/v3 vẫn giải mã được.",
    se_c2_tag: "CÔ LẬP",
    se_c2_t: "Cô lập ở mức phiên",
    se_c2_p: "IPC nền kiểm tra sender.id và origin tin cậy; cụm 12 từ và khoá riêng PQ không bao giờ ghi vào chrome.storage.session và bị xoá khi khóa ví.",
    se_c3_tag: "CHUỖI CUNG ỨNG",
    se_c3_t: "Không mã nguồn từ xa",
    se_c3_p: "Không script từ xa, không CDN ngoài, không analytics hay tracker, CSP extension chặt, không innerHTML ở các trang và quyền tối thiểu (alarms, storage).",
    se_c4_tag: "KIỂM CHỨNG",
    se_c4_t: "Kiểm thử & tái lập được",
    se_c4_p: "Hợp đồng Rust mã nguồn mở với 60 test workspace đạt, fuzzing đối kháng, bằng chứng revert Testnet công bố và chứng thực build Wasm SEP-55 có chữ ký.",
    se_audit_btn: "Đọc báo cáo kiểm toán bảo mật ↗",
    se_priv_btn: "Chính sách riêng tư ↗",
    dv_h2: "Tích hợp cho nhà phát triển",
    dv_lead: "Mọi ứng dụng web Stellar có thể kết nối Bell Wallet qua provider window.bellWallet được inject hoặc shim Freighter không đè, và ký chứng thực hậu lượng tử chỉ trong vài dòng.",
    dv_api_li1: "requestAccess() mở hộp thoại duyệt Pre-Flight xác minh origin từ sender tin cậy của Chrome và trả về địa chỉ Standard cùng mạng.",
    dv_api_li2: "signTransaction(xdr, opts) hiển thị trước tài sản, nguồn, memo và fee-bump; từ chối network passphrase lạ và XDR không giải mã được.",
    dv_api_li3: "signMessage(message, opts) trả về chứng thực ML-DSA-44 tiền tố SEP-0053 dùng ngữ cảnh ngoại tuyến bell-wallet-offchain-msg-v1.",
    dv_api_li4: "window.freighterApi phản chiếu setAllowed, requestAccess và signTransaction mà không ghi đè Freighter đã cài.",
    dv_code_h: "Kết nối & ký hậu lượng tử (dApp)",
    dv_build_h: "Build & chạy test cục bộ",
    rf_h2: "Hợp đồng & Tham chiếu",
    rf_lead: "Địa chỉ Testnet đang chạy, endpoint mạng, topic event hợp đồng và ánh xạ hàm chính của Bell Wallet v4.5.1. Các giá trị dưới đây đọc từ cùng file config.js dùng cho extension và web app.",
    rf_c_h: "Hợp đồng Testnet (Protocol 30)",
    rf_th_name: "Hợp đồng",
    rf_th_id: "Địa chỉ",
    rf_c1_l: "Bell Wallet Vault",
    rf_c2_l: "BellSwapRouter (AMM)",
    rf_c3_l: "BellYieldPool (adapter)",
    rf_c4_l: "Stellar Asset Contract của XLM",
    rf_c5_l: "Stellar Asset Contract USDC Testnet",
    rf_net_h: "Endpoint mạng (kết nối trực tiếp, không cần Relayer)",
    rf_th_net: "Mạng",
    rf_th_endpoint: "Endpoint",
    rf_net_1_k: "Testnet Soroban RPC",
    rf_net_2_k: "Testnet Horizon",
    rf_net_3_k: "Mainnet Horizon",
    rf_net_4_k: "Mainnet Soroban RPC",
    rf_net_5_k: "Testnet Friendbot (tùy chọn)",
    rf_ev_h: "Topic event của hợp đồng",
    rf_ev_p: "Tab Activity giải mã các topic #[contractevent] sau do hợp đồng Bell Wallet phát ra:",
    rf_fn_h: "Ánh xạ tính năng → hàm hợp đồng",
    rf_th_feat: "Tính năng",
    rf_th_entry: "Hàm hợp đồng",
    rf_fn_swap_k: "Vault Swap",
    rf_fn_undo_k: "Undo Send",
    rf_fn_duress_k: "Duress & Panic",
    rf_fn_legacy_k: "Bell Legacy",
    rf_fn_agent_k: "Agent Sub-Card",
    rf_fn_caps_k: "Hạn mức & Liên hệ",
    faq_h2: "FAQ & Xử lý sự cố",
    faq_lead: "Các câu hỏi thường gặp và cách xử lý nhanh những lỗi hay gặp sau khi nâng cấp.",
    faq1_q: "Standard (G…) và Quantum Vault (C…) khác nhau thế nào?",
    faq1_a: "Standard (G…) là tài khoản Stellar SEP-0005 thông thường dùng được trên Mainnet và Testnet cho nạp CEX, dApp và Horizon Swap. Quantum Vault (C…) là hợp đồng thông minh Soroban tùy chọn trên Protocol 30 bổ sung chữ ký ML-DSA-44, hạn mức từng tài sản, Vault Swap, Undo Send và thừa kế.",
    faq2_q: "Cụm 12 từ có khôi phục được cả Standard lẫn Quantum Vault không?",
    faq2_a: "Có. Cụm 12 từ BIP-39 suy ra khoá Ed25519 Standard, hạt giống ML-DSA-44 và salt vault tất định. Khi khôi phục cụm từ, ví tự tìm lại cả hai tài khoản mà không cần chép mã hợp đồng.",
    faq3_q: "Vì sao Vault Swap báo “Chưa kết nối swap router”?",
    faq3_a: "Quantum Vault tạo trước v4.5.0 không hỗ trợ set_swap_router. Hãy bấm lời nhắc Nâng cấp Vault đời cũ để triển khai vault v4.5 mới tại vaultIndex + 1 — vault cũ và tiền trong đó vẫn nguyên vẹn. Trên vault v4.5+, chỉ cần bấm Kết nối Swap Router.",
    faq4_q: "Vì sao Vault Swap không có báo giá hoặc thất bại?",
    faq4_a: "Báo giá cần thanh khoản trong BellSwapRouter và đủ số dư tài sản đầu vào trong vault. Từ v4.5.1 router Testnet đã được nạp 100 XLM và 20 USDC. Đồng thời kiểm tra két không bị đóng băng hay khóa Duress, số tiền nằm trong hạn mức ngày và đã liên kết Passkey nếu két yêu cầu 2FA cho swap.",
    faq5_q: "Vì sao giao dịch mới không hiện trong Activity?",
    faq5_a: "v4.5.1 đã sửa hai nguyên nhân: getEvents nay quét cửa sổ ledger gần nhất và phân tích asset_balance_changes của Horizon, còn Extension lẫn Web App lưu ngay tối đa 25 giao dịch trong phiên sau khi gửi. Nếu RPC tạm thời chậm, hãy bấm Làm mới.",
    faq6_q: "Làm sao cập nhật Extension mà không mất dữ liệu ví?",
    faq6_a: "Giải nén bell-wallet-extension-v4.7.0-cws.zip đè trực tiếp vào thư mục extension đang dùng rồi bấm Reload trên chrome://extensions. Ghi đè tại chỗ giữ nguyên Extension ID và két mã hoá. Hãy tải lại bản v4.5.1 trước khi quét liên kết QR passkey mới để kiểm tra origin và đăng ký khớp nhau.",
    faq7_q: "Duress PIN khác gì Panic Freeze?",
    faq7_a: "Duress PIN tạo chối bỏ hợp lý: nhập mã này sẽ mở ví mồi vô hại không chứa bí mật thật, đồng thời một Duress Key không đặc quyền riêng có thể khóa két thật on-chain. Panic Freeze là lệnh khóa on-chain lập tức chặn mọi dòng tiền ra cho tới khi mở bằng ML-DSA-44.",
    faq8_q: "Chế độ Cold-PQ bảo vệ tôi thế nào khi trình duyệt bị nhiễm?",
    faq8_a: "Cold-PQ loại khoá bí mật ML-DSA-44 và cụm 12 từ khỏi Chrome sau khi bạn sao lưu cụm từ hoặc .bellkey.json. Kẻ tấn công có khoá nóng Standard vẫn bị giam trong hạn mức ngày on-chain và sàn rút nhanh 24 giờ.",
    faq9_q: "Có ứng dụng di động native không?",
    faq9_a: "Wrapper Capacitor hiện tạm đóng băng trong lúc hoàn thiện plugin gốc. Hãy dùng Bell Wallet Extension trên Chrome/Brave/Edge và ghép sinh trắc điện thoại qua Cầu nối Passkey 0-Gas.",
    faq10_q: "Kiểm chứng hợp đồng và kiểm toán ở đâu?",
    faq10_a: "Mở liên kết Stellar Expert ở mục 12 để xem hợp đồng Testnet trực tiếp, đọc docs/SECURITY_AUDIT.md và docs/PRIVACY.md trên GitHub, và xem chứng thực build Wasm tái lập SEP-55 trong GitHub Actions.",
    cl_h2: "Lịch sử phiên bản",
    cl_lead: "Các mốc gần đây. Ghi chú đầy đủ và gói extension tải xuống nằm trên GitHub Releases.",
    cl_451_t: "Vá Vault Swap Router & Activity trực tiếp (v4.5.1)",
    cl_451_p: "Tự phát hiện vault đời cũ (isV45VaultStatus) và nâng cấp không phá dữ liệu lên v4.5; nạp 100 XLM / 20 USDC vào BellSwapRouter Testnet; sửa Activity bằng cửa sổ getEvents gần nhất, phân tích asset_balance_changes và lưu ngay giao dịch trong phiên. Gói Extension được build lại ở v4.5.1.",
    cl_450_t: "Vault Swap, Bell Legacy, Undo Send, Duress/Travel & Agent Wallet",
    cl_450_p: "Giới thiệu AMM tích-hằng-số BellSwapRouter cùng swap_vault nguyên tử, Undo Send on-chain PendingSend, Duress Key không đặc quyền và Travel Mode, Cổng nhận thừa kế độc lập với ClaimKit mã hoá, và bell-agent-mcp cho agent AI x402/MCP.",
    cl_440_t: "Sửa Passkey QR, gia cố 2FA & chuyển Standard ↔ Vault",
    cl_440_p: "Sửa duyệt passkey và liên kết QR, gia cố 2FA passkey on-chain, thêm nút gạt Standard ↔ Quantum Vault ở Home và tối giản trải nghiệm Activity.",
    cl_410_t: "Kiến trúc Quantum Vault v4 & giao diện Aurora",
    cl_410_p: "Đưa bản vá bảo mật v4.0.1 lên on-chain, salt vault v4 tất định, sàn rút nhanh 24 giờ, hạn mức theo tài sản, cô lập phiên, Cold-PQ và thiết kế lại trang chủ cùng Web App.",
    cl_btn: "Tất cả GitHub Releases ↗",
    cl_issue_btn: "Báo lỗi ↗",
    ft_ver: "Bell Wallet v4.7.0",
    foot_tag: "Ví Stellar có khiên bảo vệ — Standard trên Mainnet & Quantum Vault Protocol 30",
    ft_app: "Web App",
    ft_claim: "Cổng thừa kế",
    ft_docs: "Tài liệu",
    ft_priv: "Quyền riêng tư",
    ft_releases: "Phát hành",
    docs_copy: "Sao chép",
    docs_copied: "Đã chép",
    docs_top_aria: "Lên đầu trang",
  },
  en: {
    page_title: "Bell Wallet v4.7.0 — Documentation",
    nav_home: "Homepage",
    nav_plugins: "Plugins",
    nav_scanner: "Scanner",
    nav_claim: "Claim",
    nav_cold: "Cold Signer",
    nav_x402: "x402",
    nav_docs: "Docs",
    nav_cta: "Add to Chrome",
    docs_crumb_home: "Bell Wallet",
    docs_crumb_cur: "Documentation",
    docs_kicker: "DOCUMENTATION · v4.7.0",
    docs_h1: "Bell Wallet Documentation",
    docs_lead: "Everything you need to understand, use, and integrate Bell Wallet v4.7.0 — the non-custodial Stellar wallet pairing everyday Standard (G…) payments with the modular Bell Vault OS (C…) on Protocol 30.",
    docs_cta_app: "Open Web App",
    docs_cta_dl: "Download Extension (v4.7.0)",
    docs_cta_plugins: "Plugin Store",
    docs_cta_claim: "Heir Claim Portal",
    docs_meta_ver_l: "Version",
    docs_meta_ver_v: "v4.7.0 · MV3 Extension",
    docs_meta_net_l: "Networks",
    docs_meta_net_v: "Stellar Mainnet & Testnet",
    docs_meta_std_l: "Standards",
    docs_meta_std_v: "BIP-39 · SEP-0005 · CAP-87",
    docs_meta_lang_l: "Languages",
    docs_meta_lang_v: "English · Tiếng Việt",
    docs_meta_vault_l: "Reference Vault · Testnet",
    docs_meta_router_l: "Swap Router · Testnet",
    docs_search_ph: "Search documentation…",
    docs_search_aria: "Search documentation",
    docs_no_results: "No section matches your search.",
    docs_toc_label: "On this page",
    toc_overview: "Overview",
    toc_quickstart: "Quick Start",
    toc_modes: "Modes & Switching",
    toc_activity: "Activity Feed",
    toc_swap: "Vault Swap & DEX",
    toc_protection: "Undo, Duress & Travel",
    toc_legacy: "Bell Legacy & Heirs",
    toc_passkey: "0-Gas Passkey",
    toc_agent: "Agent Wallet",
    toc_vault_os: "Vault OS & Plugins",
    toc_security: "Security Architecture",
    vos_h2: "Bell Vault OS & Modular Plugins",
    vos_lead: "Alongside the v4.7.0 bell_wallet contract (64,312 B), Bell Vault OS v1.1.0 introduces a hardened 33,576 B smart-account micro-kernel and an on-chain BellModuleRegistry with 8 internally tested modules covering Packages A, B & C.",
    vos_th_mod: "Contract / Module",
    vos_th_size: "WASM",
    vos_th_id: "Live Testnet ID",
    vos_c1_t: "Agent Trust Protocol",
    vos_c1_p: "x402escrow v2 adds Merchant Bond staking, 20% fraud slashing, Dual-Agent Consensus, Extension Escrow Console, and MCP ATP tools.",
    vos_c2_t: "Gasless & Cold Signer",
    vos_c2_p: "Gas Sponsor paymaster reimburses relayers in USDC/XLM; Cold Signer PWA enforces strict connect-src 'none' offline signing; Pre-Sign Risk Radar warns inside approve.html.",
    vos_c3_t: "Money-Pipes, Recovery & Portals",
    vos_c3_p: "Permissionless recurring transfers, M-of-N Social Recovery with instant freeze, live Plugin Store (/wallet/plugins/), and Quantum Health Scanner (/wallet/scanner.html).",
    vos_btn_store: "Open Plugin Store →",
    vos_btn_scan: "Open Health Scanner →",
    vos_btn_cold: "Open Cold Signer ↗",
    cl_470_t: "Bell Vault OS v1.0, Packages A/B/C & Full Website Upgrade",
    cl_470_p: "Shipped the hardened BellVaultOs v1.1.0 micro-kernel (33.5 KB), 8 internally tested plugins on BellModuleRegistry (including ATP Escrow v2 with 20% bond slashing, Gas Sponsor paymaster, Money-Pipes, and Social Recovery v2), Air-Gapped Cold Signer PWA (full animated bcs2: QR frames), Pre-Sign Risk Radar, Plugin Store (/wallet/plugins/), and Quantum Health Scanner (/wallet/scanner.html).",
    toc_developers: "Developer Integration",
    toc_reference: "Contracts & Reference",
    toc_faq: "FAQ & Troubleshooting",
    toc_changelog: "Changelog",
    docs_side_h: "Open source & verified",
    docs_side_p: "Source code, security audit, SEP-55 provenance, and issues live on GitHub.",
    docs_side_link: "github.com/JustinX2016/bell-wallet ↗",
    ov_h2: "What is Bell Wallet?",
    ov_lead: "Bell Wallet is a 100% self-custodial Stellar wallet built around one 12-word BIP-39 recovery phrase. It gives you two accounts under one seed: a Standard (G…) Checking account that works everywhere today, and an optional Quantum Vault (C…) smart contract that adds post-quantum signatures and on-chain spending rules.",
    ov_flow_seed_tag: "ONE RECOVERY PHRASE",
    ov_flow_seed_t: "12-Word BIP-39 / SEP-0005",
    ov_flow_seed_p: "Deterministically recovers both the Standard key and the Quantum Vault contract.",
    ov_flow_std_tag: "EVERYDAY ACCOUNT",
    ov_flow_std_t: "Standard (G…)",
    ov_flow_std_p: "Mainnet & Testnet · instant setup · CEX & Freighter dApps · 1-TX Horizon Swap.",
    ov_flow_vlt_tag: "GUARDED VAULT",
    ov_flow_vlt_t: "Quantum Vault (C…)",
    ov_flow_vlt_p: "Protocol 30 · ML-DSA-44 · per-asset caps · Vault Swap · Undo Send · Legacy · Passkey.",
    ov_c1_tag: "TIER 1 · STANDARD",
    ov_c1_t: "Standard (G…)",
    ov_c1_p: "A standard SEP-0005 Stellar account created in about one second with zero on-chain transactions. Use it for daily payments, exchange deposits, and any Freighter-compatible dApp.",
    ov_c2_tag: "TIER 2 · QUANTUM VAULT",
    ov_c2_t: "Quantum Vault (C…)",
    ov_c2_p: "A Soroban smart contract with native CAP-87 ML-DSA-44 verification, independent XLM and USDC spending caps, trusted contacts, and five on-chain security gates.",
    ov_c3_tag: "TIER 3 · COLD-PQ",
    ov_c3_t: "Cold-PQ Mode",
    ov_c3_p: "An optional hardening mode that removes the ML-DSA-44 secret key and 12-word seed from the browser entirely, keeping only monitoring keys online.",
    ov_tbl_feat: "Property",
    ov_tbl_val: "Details",
    ov_sp1_k: "Version",
    ov_sp1_v: "v4.6.0 — Chrome/Brave/Edge MV3 Extension, Offline Claim Portal, Protocol 30 contracts",
    ov_sp2_k: "Networks",
    ov_sp2_v: "Stellar Mainnet & Testnet (CAP-87 ML-DSA-44 runs on Protocol 30 Testnet Preview)",
    ov_sp3_k: "Assets",
    ov_sp3_v: "Native XLM and USDC (Circle USDC on Testnet) with independent per-asset caps",
    ov_sp4_k: "Standards",
    ov_sp4_v: "BIP-39, SEP-0005, SEP-0053, SEP-55, CAP-51, CAP-87, CAP-46",
    ov_sp5_k: "Surfaces",
    ov_sp5_v: "Browser Extension, Claim Portal, Heir Claim Portal, 0-Gas Passkey Bridge, Agent Wallet (MCP)",
    ov_sp6_k: "Custody",
    ov_sp6_v: "100% self-custodial — keys stay local; zero trackers, zero remote code, zero external CDNs",
    ov_note_t: "Mainnet vs Protocol 30 Testnet",
    ov_note_p: "Standard (G…) transacts live on Stellar Mainnet and Testnet today. Quantum Vault (C…) relies on native CAP-87 ML-DSA-44 verification available on the Stellar Protocol 30 Testnet Preview. The wallet checks network support before any vault action.",
    qs_h2: "Quick Start",
    qs_lead: "Choose the surface that fits your workflow. All surfaces share the same 12-word seed, the same encrypted .bellkey.json v3 backup format, and direct Stellar RPC connections.",
    qs_ext_tag: "FLAGSHIP · MV3",
    qs_ext_t: "Browser Extension",
    qs_ext_p: "Chrome, Brave, or Edge Manifest V3 extension (v4.6.0). Adds window.bellWallet and a non-clobbering Freighter shim for Stellar dApps.",
    qs_ext_s1: "Download the v4.6.0 zip and unzip it into a permanent folder.",
    qs_ext_s2: "Open chrome://extensions and turn on Developer mode.",
    qs_ext_s3: "Click Load unpacked and select the extracted folder.",
    qs_web_tag: "CLAIM & PASSKEY",
    qs_web_t: "Web Companion Portals",
    qs_web_p: "No separate web wallet app needed — use the standalone Heir Claim Portal for Bell Legacy and the 0-Gas Passkey Bridge directly in your browser alongside the Extension.",
    qs_web_btn: "Open Claim Portal →",
    qs_restore_t: "Creating, backing up & restoring",
    qs_restore_p: "Generate a new 12-word BIP-39 phrase (with a mandatory 2-word verification quiz) or restore an existing wallet from your 12 words or a unified .bellkey.json v3 file.",
    qs_restore_li1: "One phrase derives your Standard (G…) Ed25519 key, your ML-DSA-44 quantum seed, and a deterministic vault salt.",
    qs_restore_li2: "Restoring your 12 words automatically rediscovers both Standard (G…) and Quantum Vault (C…) via offline contract-ID prediction and on-chain discovery.",
    qs_restore_li3: "Local vaults and .bellkey.json exports are encrypted with Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM (AAD-bound) and stay backward-compatible with legacy backups.",
    qs_first_t: "Your first five minutes",
    qs_st1: "Create a wallet or restore one; pick Mainnet or Testnet from the network pill.",
    qs_st2: "On Testnet, tap the Faucet button to fund your Standard (G…) account via Friendbot.",
    qs_st3: "Receive or deposit XLM and USDC into Standard (G…); send payments or swap via Horizon DEX.",
    qs_st4: "When balances grow, activate Quantum Vault (C…) in one transaction and fund it from Standard.",
    qs_update_t: "Updating the Extension safely",
    qs_update_p: "To update from an older version (v4.4 or earlier), overwrite the files inside your existing extension folder in place, then click Reload on chrome://extensions. This keeps the same Extension ID and preserves your locally encrypted vault and settings.",
    md_h2: "Modes & Switching",
    md_lead: "Every wallet has two complementary accounts. Switch between Standard (G…) and Quantum Vault (C…) at any time from the Home view — sends and swaps automatically use the selected account as their source.",
    md_th_cap: "Capability",
    md_th_std: "Standard (G…)",
    md_th_vlt: "Quantum Vault (C…)",
    md_r1_k: "Address & keys",
    md_r1_a: "Standard Ed25519 account (SEP-0005); hot key on Mainnet & Testnet.",
    md_r1_b: "Soroban contract ID (C…); owner Ed25519 + CAP-87 ML-DSA-44 + optional Passkey.",
    md_r2_k: "Activation",
    md_r2_a: "Instant — ready in about one second with zero on-chain transactions.",
    md_r2_b: "One transaction init_shielded using a deterministic contract salt; auto-connects the swap router on fresh v4.5 vaults.",
    md_r3_k: "Signing",
    md_r3_a: "Ed25519 signatures from locally encrypted keys.",
    md_r3_b: "ML-DSA-44 post-quantum verification, optional 0-Gas Passkey P-256 + UV flag, or 2-of-3 Guardian quorum.",
    md_r4_k: "Spending controls",
    md_r4_a: "Full spending signed by the hot key; best for small daily balances.",
    md_r4_b: "Independent per-asset daily caps, unknown-recipient ceilings, trusted contacts, Undo Send, Panic Freeze, Duress lock, and a 24h fast-exit floor.",
    md_r5_k: "Swap & features",
    md_r5_a: "1-TX Horizon DEX path payments (XLM ⇄ USDC) with automatic USDC trustline.",
    md_r5_b: "Atomic Vault Swap through BellSwapRouter, on-chain Undo Send, Bell Legacy, and scoped Agent Sub-Cards.",
    md_r6_k: "Best for",
    md_r6_a: "CEX deposits, Freighter-compatible dApps, everyday spending.",
    md_r6_b: "Long-term savings guarded by on-chain rules and post-quantum signatures.",
    md_switch_t: "How to switch accounts",
    md_sw1: "In the Extension Home view, use the segmented control Standard ↔ Quantum Vault to switch the active view. In the Web App, use the two account cards.",
    md_sw2: "The selected account becomes the default source for Send and Swap, and its balance and address are shown at the top.",
    md_sw3: "Deposit moves funds from Standard (G…) into the Vault (C…); rebalance back by sending from the Vault to Standard. Swap can also route directly from the Vault when the source toggle is set to Vault.",
    md_det_t: "Deterministic vault derivation & recovery",
    md_det_code_h: "Deterministic contract salt (v4)",
    md_det_li1: "Restoring 12 words predicts your Quantum Vault contract ID offline — no manual contract ID backup needed.",
    md_det_li2: "Multiple vaults are derived by incrementing vaultIndex (0, 1, 2, …).",
    md_det_li3: "After recovery the wallet compares your local key fingerprint against on-chain mldsa_pk_hash and warns immediately if the key was rotated.",
    md_legacy_t: "Legacy vaults (created before v4.5)",
    md_legacy_p: "Older vault contracts do not expose swap_router_set in status(), so calls like set_swap_router or Undo Send would fail with a missing-value VM error. Since v4.5.1 the wallet detects legacy vaults automatically (isV45VaultStatus) and offers a non-destructive upgrade: it deploys a fresh v4.5 vault at vaultIndex + 1, initializes shielding, and connects the swap router while leaving the old vault and its funds untouched.",
    md_cold_t: "Cold-PQ Mode",
    md_cold_p: "Enabled from Settings, Cold-PQ Mode strips both the ML-DSA-44 secret key and the 12-word seed from browser storage after you back up your phrase or .bellkey.json. The browser keeps only the public keys for monitoring.",
    md_cold_li1: "Any over-cap transfer or policy change requires the offline .bellkey.json backup.",
    md_cold_li2: "Even if browser malware steals the hot Standard key, vault funds remain bounded by on-chain daily caps and the 24h fast-exit floor.",
    ac_h2: "Activity & Transaction History",
    ac_lead: "The Activity tab shows real on-chain history directly from Horizon and Soroban RPC — with no relayer dependency — and in v4.5.1 now surfaces every new transaction immediately with accurate amounts.",
    ac_f1_tag: "DIRECT RPC + HORIZON",
    ac_f1_t: "Recent-first event scan",
    ac_f1_p: "getDirectActivity queries getEvents in recent-first ledger windows (2000, 6000, 14000) with up to two cursor hops, deduplicates by transaction hash, topic, and ledger, and always prefers the richest topic when one transaction emits several.",
    ac_f2_tag: "BALANCE CHANGES",
    ac_f2_t: "Real amounts & counterparties",
    ac_f2_p: "Horizon invoke_host_function records are parsed through asset_balance_changes so deposits, sends, receives, and Vault Swaps show the actual asset, amount, and direction.",
    ac_f3_tag: "SESSION PERSISTENCE",
    ac_f3_t: "Instant visibility",
    ac_f3_p: "After you submit a transaction, the Extension keeps up to 25 recent session entries in chrome.storage.session and the Web App keeps them in state.sessionTxs, merging them with on-chain events without overwriting richer data.",
    ac_f4_tag: "CLEAN STREAM",
    ac_f4_t: "Noise filtering & decoy safety",
    ac_f4_p: "Empty trustline bookkeeping is hidden while real vault operations and session echoes always appear. In Duress decoy mode, all real activity and hashes are scrubbed from view.",
    ac_demo_1_t: "Deposit to Vault",
    ac_demo_1_s: "25.00 XLM · Checking → Quantum Vault",
    ac_demo_2_t: "Vault Swap via BellSwapRouter",
    ac_demo_2_s: "10.00 XLM → 1.8132217 USDC · zero allowance",
    ac_demo_3_t: "Pending Send · Undo Window",
    ac_demo_3_s: "1.00 XLM queued · cancel before deadline ledger",
    sw_h2: "Vault Swap & Stellar DEX",
    sw_lead: "Swap XLM and USDC from either account. Standard uses Stellar's native Horizon DEX; Quantum Vault trades atomically against a constant-product AMM router with zero lingering token allowance.",
    sw_a_tag: "STANDARD (G…)",
    sw_a_t: "1-TX Horizon DEX Swap",
    sw_a_p: "Settles in a single Horizon path-payment transaction. If you hold no USDC trustline yet, the wallet adds it automatically before swapping.",
    sw_a_li1: "Live quotes fetched directly from Stellar Horizon",
    sw_a_li2: "Works on both Mainnet and Testnet with no relayer dependency",
    sw_b_tag: "QUANTUM VAULT (C…)",
    sw_b_t: "Atomic Vault Swap",
    sw_b_p: "The vault calls swap_vault to trade directly from its own balance through BellSwapRouter — a constant-product AMM — with no approval left behind.",
    sw_b_li1: "Zero lingering allowance (authorize_token_transfer) and post-swap balance-delta checks",
    sw_b_li2: "Mandatory min_out and deadline_ledger protect against slippage and stale quotes",
    sw_b_li3: "Enforces Panic Freeze, daily caps, PendingSend reservations, and Passkey 2FA when policy requires",
    sw_b_li4: "Fresh v4.5 vaults auto-connect the swap router; legacy vaults show an upgrade prompt",
    sw_live_tag: "LIVE TESTNET LIQUIDITY",
    sw_live_res_k: "Pool reserves",
    sw_live_q1_k: "10 XLM → USDC",
    sw_live_q2_k: "1 USDC → XLM",
    sw_live_fee_k: "Pool fee",
    sw_live_p: "The Testnet BellSwapRouter was seeded with 100 XLM and 20 USDC in v4.5.1 so quotes and swaps work out of the box. Reserves change with trades.",
    sw_code_h: "swap_vault (Soroban contract call)",
    sw_note_t: "Vault Swap says “No swap router connected”?",
    sw_note_p: "If your Quantum Vault was created before v4.5.0, upgrade it first using the non-destructive Legacy Vault Upgrade prompt. On a v4.5+ vault, tap Connect Swap Router to link the live Testnet router.",
    pr_h2: "Undo Send, Duress & Travel Mode",
    pr_lead: "On-chain safety switches that protect you before, during, and after a compromise — enforced by the Quantum Vault contract, not just browser UI.",
    pr_undo_tag: "ON-CHAIN UNDO SEND",
    pr_undo_t: "Configurable PendingSend window",
    pr_undo_p: "Set an undo delay from 0 up to 720 ledgers (about one hour). Queued sends reserve funds across every spending path until they execute or are cancelled.",
    pr_undo_li1: "Cancel or execute any pending send before its deadline ledger",
    pr_undo_li2: "Reservations are respected in Shield and Standard modes and in CAP-46 contexts",
    pr_undo_li3: "Auto-cleared on Panic Freeze, Duress lock, shield disable, or instant exit",
    pr_panic_tag: "BW-01 · PANIC FREEZE",
    pr_panic_t: "Emergency outflow lock",
    pr_panic_p: "Panic Freeze blocks every contract outflow — including instant full exit — until explicitly unlocked with a verified ML-DSA-44 signature.",
    pr_panic_li1: "Guards sends, Sub-Card payments, swaps, and fast exit",
    pr_panic_li2: "Unfreeze requires unfreeze_pq with a valid post-quantum signature",
    pr_duress_tag: "PLAUSIBLE DENIABILITY",
    pr_duress_t: "Duress PIN & zero-privilege Duress Key",
    pr_duress_p: "Arm a separate Duress PIN: unlocking with it opens a harmless decoy Standard wallet containing zero real secrets, while an optional zero-privilege on-chain Duress Key can freeze the vault even under 2-of-3 Guardians.",
    pr_duress_li1: "Decoy slot never stores owner, ML-DSA-44, or seed secrets — and no duress hash is kept in storage",
    pr_duress_li2: "Duress Key only has power to lock (duress_lock_by_key), never to move funds",
    pr_duress_li3: "Decoy mode scrubs real balances, settings, and activity from every view",
    pr_travel_tag: "TEMPORARY CLAMP",
    pr_travel_t: "Travel Mode",
    pr_travel_p: "Before a trip, activate Travel Mode to temporarily tighten XLM and USDC daily caps and enable a short undo delay. Your exact pre-travel caps are snapshotted and restored with one tap.",
    pr_travel_li1: "Only lowers existing caps — never raises them",
    pr_travel_li2: "Restores both caps cleanly when you return",
    pr_guard_t: "Always-on vault guards",
    pr_guard_p: "Every vault action also passes a 24-hour minimum fast-exit cooldown (17,280 ledgers) and, when 2-of-3 Guardians are enabled, require_solo() blocks every single-key shortcut.",
    lg_h2: "Bell Legacy & Heir Claim Portal",
    lg_lead: "Program on-chain inheritance from your Quantum Vault and hand each heir an encrypted, portable .claimkit.json they can redeem from any device — even without Bell Wallet installed.",
    lg_s1: "Plan: choose heirs, assign share_bps totaling 10,000 basis points, and optionally set a check-in cadence and recovery window.",
    lg_s2: "Anchor: set_heir_root stores your Merkle root on-chain; the wallet builds per-heir Merkle proofs locally.",
    lg_s3: "Export: download a per-heir .claimkit.json bundle, optionally protected with a passphrase using bell-claimkit-enc-v1 (AES-256-GCM + KDF v2, passphrase ≥ 6 chars).",
    lg_s4: "Claim: the heir opens the standalone Claim Portal, verifies the proof against the live contract, unwinds deployed yield if needed, and claims or withdraws vested drips.",
    lg_kit_tag: "ENCRYPTED .CLAIMKIT.JSON",
    lg_kit_t: "AAD-bound ClaimKits",
    lg_kit_p: "Encrypted ClaimKits bind the ciphertext to both walletId and the Merkle root as AES-GCM AAD, so tampering with either field fails decryption. Plaintext bundles are also supported.",
    lg_portal_tag: "ZERO-TRUST PORTAL",
    lg_portal_t: "Standalone Claim Portal",
    lg_portal_p: "The Claim Portal runs entirely in the browser with zero external CDNs and zero innerHTML. Files never leave the device and an emergency heir secret (S…) is kept in memory only.",
    lg_portal_btn: "Open Heir Claim Portal →",
    pk_h2: "0-Gas Passkey Signer",
    pk_lead: "Use your device's built-in passkey (FIDO2 P-256 / WebAuthn) to approve vault transfers and check-ins without paying XLM gas or exposing your owner secret.",
    pk_f1_tag: "CAP-51 + UV",
    pk_f1_t: "Hardware-backed verification",
    pk_f1_p: "On-chain verification requires both User Present and User Verified flags ((flags & 0x05) == 0x05). Registration runs a local WebCrypto Proof-of-Possession before set_passkey is submitted.",
    pk_f2_tag: "RAM-ONLY BRIDGE",
    pk_f2_t: "Ephemeral Passkey Bridge",
    pk_f2_p: "The Passkey Bridge (p.html) keeps sessions in RAM with a 3-minute TTL, 128-bit session IDs, creator-token cancellation, and 429 backpressure. Private passkey credentials and biometrics never leave your device.",
    pk_f3_tag: "EXTENSION POLLING",
    pk_f3_t: "Background approval polling",
    pk_f3_p: "In the Extension, passkey polling runs inside the background service worker (EXT_PASSKEY_START) so Hybrid Bluetooth / phone QR approvals keep working even if the popup is closed.",
    pk_f4_tag: "ON-CHAIN POLICY",
    pk_f4_t: "Passkey 2FA policies",
    pk_f4_p: "Set passkey policy on-chain to require a linked passkey for sensitive actions such as Vault Swap (ACT_PASSKEY_SWAP), while daily limits and per-asset caps still apply on top.",
    pk_note_t: "Verified domain binding",
    pk_note_p: "WebAuthn assertions are checked against rpIdHash for bell.astroteam.site and the exact origin https://bell.astroteam.site; any crossOrigin marker other than false is rejected.",
    pk_btn: "Open 0-Gas Passkey Bridge →",
    ag_h2: "Bell Agent Wallet (x402 + MCP)",
    ag_lead: "Give AI agents a bounded on-chain spending card instead of your private keys. Bell Agent Wallet pairs scoped Sub-Cards on the Quantum Vault with an MCP stdio server and HTTP 402 payment middleware.",
    ag_c1_tag: "ON-CHAIN SUBCARD",
    ag_c1_t: "Scoped Sub-Card",
    ag_c1_p: "set_subcard issues a dedicated holder key with per-asset budgets, a merchant whitelist, and a spending window. subcard_pay settles transfers on-chain and revoke_subcard turns it off instantly.",
    ag_c2_tag: "MCP STDIO SERVER",
    ag_c2_t: "Agent tooling over MCP",
    ag_c2_p: "packages/bell-agent-mcp exposes MCP tools bell_agent_status, bell_agent_pay_subcard, bell_agent_fetch_x402, and bell_agent_mcp_config, compatible with MCP protocol versions 2024-11-05 and 2025-03-26.",
    ag_c3_tag: "X402 MIDDLEWARE",
    ag_c3_t: "HTTP 402 paid APIs",
    ag_c3_p: "Paid APIs return HTTP 402 with payment terms; the agent pays via subcard_pay and retries with X-Payment-Tx. Merchant verification uses an atomic lock, rejects replays with HTTP 409, and prevents CAP-67 classic + SAC double counting.",
    ag_code_h: "Agent Wallet quickstart",
    ag_li1: "The agent process holds only the scoped Sub-Card key — never the vault owner key or ML-DSA-44 secret.",
    ag_li2: "Strict numeric validation, network checks, and fail-fast asset contract resolution run before any payment.",
    ag_li3: "Transient spend state is persisted atomically to avoid stale double-spend windows.",
    se_h2: "Security Architecture",
    se_lead: "Protection is layered from the Soroban contract up to the browser UI. Every Quantum Vault action must clear five on-chain checks; if any fails, the transaction reverts and no funds move.",
    se_g1_t: "Post-quantum signature (CAP-87)",
    se_g1_p: "Domain-separated context binds network, contract ID, action, and nonce to prevent cross-chain replay, with on-chain mldsa_pk_hash staleness detection.",
    se_g2_t: "WebAuthn P-256 + UV flag (CAP-51)",
    se_g2_p: "Requires both User Present and User Verified biometric flags on-chain, paired with local WebCrypto Proof-of-Possession before registration.",
    se_g3_t: "Emergency Panic Freeze (BW-01)",
    se_g3_p: "Blocks all contract outflows — including instant full exit — until explicitly unlocked with a verified ML-DSA-44 signature.",
    se_g4_t: "Per-asset daily & untrusted caps (BW-07)",
    se_g4_p: "Independent daily allowances and unknown-recipient ceilings for XLM and USDC, so an XLM limit never unlocks USDC spending. Removing a trusted contact revokes it on-chain.",
    se_g5_t: "24h exit floor & 2-of-3 quorum (BW-02)",
    se_g5_p: "Timelocked fast exit enforces a minimum 17,280-ledger (~24h) cooldown, and require_solo() blocks every single-key bypass while 2-of-3 Guardians are active.",
    se_c1_tag: "LOCAL CRYPTO",
    se_c1_t: "Hardened local vault",
    se_c1_p: "Vault snapshots and .bellkey.json v3 use Memory-Hard 4 MB ROMix + 600,000 PBKDF2-SHA256 + AES-256-GCM with AAD metadata binding. Legacy v1/v2/v3 encrypted backups still decrypt cleanly.",
    se_c2_tag: "ISOLATION",
    se_c2_t: "Session-level isolation",
    se_c2_p: "Background IPC verifies sender.id and trusted origin; mnemonics and PQ private keys never enter chrome.storage.session and are wiped on lock.",
    se_c3_tag: "SUPPLY CHAIN",
    se_c3_t: "Zero remote code",
    se_c3_p: "No remote scripts, no external CDNs, no analytics or trackers, strict extension CSP, zero innerHTML in pages, and least-privilege permissions (alarms, storage).",
    se_c4_tag: "VERIFICATION",
    se_c4_t: "Tested & reproducible",
    se_c4_p: "Open-source Rust contracts with 60 passing workspace tests, adversarial regression tests, documented live Testnet deployments, and SEP-55 signed Wasm build provenance.",
    se_audit_btn: "Read Security Audit Report ↗",
    se_priv_btn: "Privacy Policy ↗",
    dv_h2: "Developer Integration",
    dv_lead: "Any Stellar web application can connect to Bell Wallet through the injected window.bellWallet provider or the non-clobbering Freighter shim — and sign post-quantum proofs in a few lines.",
    dv_api_li1: "requestAccess() opens a Pre-Flight approval window verified from Chrome's trusted sender origin and returns the Standard address and network.",
    dv_api_li2: "signTransaction(xdr, opts) previews asset, source, memo, and fee-bump details; it rejects foreign network passphrases and undecodable XDR.",
    dv_api_li3: "signMessage(message, opts) returns a SEP-0053-prefixed ML-DSA-44 proof using the offline context bell-wallet-offchain-msg-v1.",
    dv_api_li4: "window.freighterApi mirrors setAllowed, requestAccess, and signTransaction without overwriting an installed Freighter provider.",
    dv_code_h: "Connect & post-quantum sign (dApp)",
    dv_build_h: "Build & test locally",
    rf_h2: "Contracts & Reference",
    rf_lead: "Live Testnet addresses, network endpoints, contract event topics, and entry-point shortcuts for Bell Wallet v4.5.1. All values below are read from the same config.js shipped with the extension and web app.",
    rf_c_h: "Testnet contracts (Protocol 30)",
    rf_th_name: "Contract",
    rf_th_id: "Address",
    rf_c1_l: "Bell Wallet Vault",
    rf_c2_l: "BellSwapRouter (AMM)",
    rf_c3_l: "BellYieldPool (adapter)",
    rf_c4_l: "XLM Stellar Asset Contract",
    rf_c5_l: "Testnet USDC Stellar Asset Contract",
    rf_net_h: "Network endpoints (direct, no relayer required)",
    rf_th_net: "Network",
    rf_th_endpoint: "Endpoint",
    rf_net_1_k: "Testnet Soroban RPC",
    rf_net_2_k: "Testnet Horizon",
    rf_net_3_k: "Mainnet Horizon",
    rf_net_4_k: "Mainnet Soroban RPC",
    rf_net_5_k: "Testnet Friendbot (optional)",
    rf_ev_h: "Contract event topics",
    rf_ev_p: "The Activity feed decodes these #[contractevent] topics emitted by the Bell Wallet contract:",
    rf_fn_h: "Feature to entry-point map",
    rf_th_feat: "Feature",
    rf_th_entry: "Contract entry points",
    rf_fn_swap_k: "Vault Swap",
    rf_fn_undo_k: "Undo Send",
    rf_fn_duress_k: "Duress & Panic",
    rf_fn_legacy_k: "Bell Legacy",
    rf_fn_agent_k: "Agent Sub-Card",
    rf_fn_caps_k: "Caps & Contacts",
    faq_h2: "FAQ & Troubleshooting",
    faq_lead: "Common questions and quick fixes for the issues most often seen after upgrading.",
    faq1_q: "What is the difference between Standard (G…) and Quantum Vault (C…)?",
    faq1_a: "Standard (G…) is a plain SEP-0005 Stellar account that works on Mainnet and Testnet today for CEX deposits, dApps, and Horizon Swaps. Quantum Vault (C…) is an optional Soroban smart contract on Protocol 30 adding ML-DSA-44 signatures, per-asset caps, Vault Swap, Undo Send, and inheritance.",
    faq2_q: "Does my 12-word phrase recover both Standard and Quantum Vault?",
    faq2_a: "Yes. Your 12-word BIP-39 phrase derives the Standard Ed25519 key, your ML-DSA-44 seed, and a deterministic vault salt. Restoring the phrase rediscovers both accounts without copying any contract ID.",
    faq3_q: "Why does Vault Swap show “No swap router connected”?",
    faq3_a: "Quantum Vaults created before v4.5.0 do not support set_swap_router. Click the Legacy Vault Upgrade prompt to deploy a fresh v4.5 vault at vaultIndex + 1 — your old vault and funds stay untouched. On a v4.5+ vault, simply tap Connect Swap Router.",
    faq4_q: "Why would a Vault Swap have no quote or fail?",
    faq4_a: "A quote needs liquidity in BellSwapRouter and enough vault balance for the input asset. In v4.5.1 the Testnet router is seeded with 100 XLM and 20 USDC. Also check that the vault is not frozen or in Duress lock, that the amount fits your per-asset daily cap, and that a Passkey is linked if the vault requires swap 2FA.",
    faq5_q: "Why did a new transaction not appear in Activity?",
    faq5_a: "v4.5.1 fixed two causes: getEvents now scans recent-first ledger windows and parses Horizon asset_balance_changes, and both Extension and Web App persist up to 25 session transactions immediately after submit. If an RPC call was transiently slow, tap Refresh.",
    faq6_q: "How do I update the Extension without losing my wallet data?",
    faq6_a: "Unzip bell-wallet-extension-v4.7.0-cws.zip directly over your existing unpacked extension folder, then click Reload on chrome://extensions. Overwriting in place keeps the Extension ID and your encrypted vault. Re-download v4.5.1 before scanning a new passkey QR link so the origin and registration checks match.",
    faq7_q: "What is the difference between Duress PIN and Panic Freeze?",
    faq7_a: "Duress PIN gives plausible deniability: entering it opens a harmless decoy wallet with zero real secrets while a separate zero-privilege Duress Key can lock the real vault on-chain. Panic Freeze is an immediate on-chain lock that blocks every outflow until unlocked with ML-DSA-44.",
    faq8_q: "How does Cold-PQ Mode protect me if my browser is compromised?",
    faq8_a: "Cold-PQ Mode removes the ML-DSA-44 secret key and 12-word seed from Chrome after you back up your phrase or .bellkey.json. Any attacker with the hot Standard key is still trapped inside the on-chain daily caps and the 24h fast-exit floor.",
    faq9_q: "Is there a native mobile app?",
    faq9_a: "The Capacitor native wrapper is currently frozen while shared native plugins are developed. Use the Chrome/Brave/Edge Extension on desktop and link your phone biometrics through the 0-Gas Passkey Bridge.",
    faq10_q: "Where can I verify the contracts and audit?",
    faq10_a: "Open the Stellar Expert links in section 12 for live Testnet contracts, read docs/SECURITY_AUDIT.md and docs/PRIVACY.md on GitHub, and inspect the SEP-55 reproducible Wasm build provenance under GitHub Actions.",
    cl_h2: "Changelog",
    cl_lead: "Recent milestones. Full notes and downloadable extension packages are on GitHub Releases.",
    cl_451_t: "Vault Swap Router Upgrade & Live Activity Hotfix",
    cl_451_p: "Detects legacy vaults (isV45VaultStatus) and upgrades them non-destructively to v4.5; seeds Testnet BellSwapRouter with 100 XLM / 20 USDC; fixes Activity with recent-first getEvents windows, asset_balance_changes parsing, and immediate session transaction persistence. Extension zips rebuilt at v4.5.1.",
    cl_450_t: "Vault Swap, Bell Legacy, Undo Send, Duress/Travel & Agent Wallet",
    cl_450_p: "Introduced the BellSwapRouter constant-product AMM and atomic swap_vault, on-chain Undo Send PendingSend, zero-privilege Duress Key and Travel Mode, the standalone Heir Claim Portal with encrypted ClaimKits, and bell-agent-mcp for x402/MCP AI agents.",
    cl_440_t: "Passkey QR Fix, 2FA Hardening & Standard ↔ Vault Switch",
    cl_440_p: "Fixed passkey approval and QR links, hardened on-chain passkey 2FA, added the Home view Standard ↔ Quantum Vault segmented switch, and cleaned up the Activity experience.",
    cl_410_t: "Quantum Vault v4 Architecture & Aurora UI",
    cl_410_p: "Shipped the hardened v4.0.1 security patch on-chain, deterministic v4 vault salt, 24h fast-exit floor, per-asset caps, session isolation, Cold-PQ mode, and the redesigned homepage and Web App.",
    cl_btn: "All GitHub Releases ↗",
    cl_issue_btn: "Report an Issue ↗",
    ft_ver: "Bell Wallet v4.7.0",
    foot_tag: "The Guarded Stellar Wallet — Standard on Mainnet & Protocol 30 Quantum Vault",
    ft_app: "Web App",
    ft_claim: "Claim Portal",
    ft_docs: "Docs",
    ft_priv: "Privacy",
    ft_releases: "Releases",
    docs_copy: "Copy",
    docs_copied: "Copied",
    docs_top_aria: "Back to top",
  },
};

let currentLang = "en";
let activeSection = "overview";

function t(key) {
  return (I18N[currentLang] && I18N[currentLang][key]) || I18N.en[key] || key;
}

const sections = Array.from(document.querySelectorAll(".docs-sec"));
const tocLinks = Array.from(document.querySelectorAll("#docs-toc a"));
const tocByHash = new Map(tocLinks.map((a) => [a.getAttribute("href").slice(1), a]));

function setActiveSection(id) {
  const link = tocByHash.get(id);
  if (!link || link.classList.contains("docs-hidden")) return;
  activeSection = id;
  tocLinks.forEach((a) => {
    a.classList.toggle("active", a === link);
  });
}

function applyFilter(raw) {
  const q = String(raw || "").trim().toLowerCase();
  let hits = 0;
  for (const sec of sections) {
    const haystack = sec.textContent.toLowerCase();
    const match = !q || haystack.includes(q) || sec.id.toLowerCase().includes(q);
    sec.classList.toggle("docs-hidden", !match);
    const link = tocByHash.get(sec.id);
    if (link) link.classList.toggle("docs-hidden", !match);
    if (match) hits += 1;
  }
  const empty = el("docs-no-results");
  if (empty) empty.classList.toggle("hidden", hits > 0);
  requestScrollUpdate();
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
  document.querySelectorAll("[data-i18n-ph]").forEach((node) => {
    node.setAttribute("placeholder", t(node.dataset.i18nPh));
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
    node.setAttribute("aria-label", t(node.dataset.i18nAria));
  });
  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.textContent = t("docs_copy");
    btn.classList.remove("copied");
  });
  const search = el("docs-search");
  if (search) applyFilter(search.value);
}

function hydrateConfig() {
  const c = WALLET_CONFIG || {};
  const setLink = (id, cid) => {
    const node = el(id);
    if (node && cid) node.href = EXPERT_CONTRACT + encodeURIComponent(cid);
  };
  if (c.walletId) {
    const shortW = `${c.walletId.slice(0, 7)}…${c.walletId.slice(-4)}`;
    if (el("docs-wallet-id")) el("docs-wallet-id").textContent = shortW;
    if (el("rf-wallet-id")) el("rf-wallet-id").textContent = c.walletId;
    setLink("docs-wallet-link", c.walletId);
    setLink("rf-wallet-link", c.walletId);
  }
  if (c.swapRouterId) {
    const shortR = `${c.swapRouterId.slice(0, 7)}…${c.swapRouterId.slice(-4)}`;
    if (el("docs-router-id")) el("docs-router-id").textContent = shortR;
    if (el("rf-router-id")) el("rf-router-id").textContent = c.swapRouterId;
    setLink("docs-router-link", c.swapRouterId);
    setLink("docs-router-link-2", c.swapRouterId);
    setLink("rf-router-link-3", c.swapRouterId);
  }
  if (c.yieldPoolId) {
    if (el("rf-yield-id")) el("rf-yield-id").textContent = c.yieldPoolId;
    setLink("rf-yield-link", c.yieldPoolId);
  }
  if (c.nativeSac && el("rf-native-sac")) el("rf-native-sac").textContent = c.nativeSac;
  if (c.circleUsdcSac && el("rf-usdc-sac")) el("rf-usdc-sac").textContent = c.circleUsdcSac;
}

// Scroll handling: nav glass state, back-to-top visibility, and scrollspy
const navEl = el("site-nav");
const topBtn = el("docs-to-top");
let scrollRaf = 0;

function onScrollFrame() {
  scrollRaf = 0;
  const y = window.scrollY || window.pageYOffset || 0;
  if (navEl) navEl.classList.toggle("scrolled", y > 24);
  if (topBtn) topBtn.classList.toggle("hidden", y < 560);
  if (!sections.length) return;
  const visible = sections.filter((s) => !s.classList.contains("docs-hidden"));
  if (!visible.length) return;
  let current = visible[0].id;
  for (const sec of visible) {
    const top = sec.getBoundingClientRect().top;
    if (top <= 150) current = sec.id;
    else break;
  }
  // Keep an explicit anchor active near the bottom of the page
  if (window.innerHeight + y >= document.documentElement.scrollHeight - 12) {
    current = visible[visible.length - 1].id;
  }
  setActiveSection(current);
}

function requestScrollUpdate() {
  if (scrollRaf) return;
  scrollRaf = window.requestAnimationFrame(onScrollFrame);
}

window.addEventListener("scroll", requestScrollUpdate, { passive: true });
window.addEventListener("resize", requestScrollUpdate, { passive: true });

if (topBtn) {
  topBtn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (history.replaceState) history.replaceState(null, "", location.pathname + location.search);
  });
}

tocLinks.forEach((a) => {
  a.addEventListener("click", () => {
    const id = a.getAttribute("href").slice(1);
    setActiveSection(id);
  });
});

// Language buttons
document.querySelectorAll(".lang-btn").forEach((b) => {
  b.addEventListener("click", () => applyLanguage(b.dataset.lang));
});

// Search filter
const searchInput = el("docs-search");
if (searchInput) {
  searchInput.addEventListener("input", () => applyFilter(searchInput.value));
}

// Copy buttons (code blocks + contract IDs)
document.addEventListener("click", async (e) => {
  const targetEl = e.target instanceof Element ? e.target : null;
  const btn = targetEl ? targetEl.closest(".copy-btn") : null;
  if (!btn) return;
  const src = el(btn.dataset.copyTarget);
  if (!src) return;
  const text = src.textContent.trim();
  try {
    await navigator.clipboard.writeText(text);
    btn.classList.add("copied");
    btn.textContent = t("docs_copied");
    setTimeout(() => {
      btn.classList.remove("copied");
      btn.textContent = t("docs_copy");
    }, 1600);
  } catch {}
});

// Boot
hydrateConfig();
const params = new URLSearchParams(location.search);
const queryLang = params.get("lang");
let savedLang = null;
try { savedLang = localStorage.getItem(LANG_KEY); } catch {}
if (queryLang === "vi" || queryLang === "en") currentLang = queryLang;
else if (savedLang === "vi") currentLang = "vi";
applyLanguage(currentLang);
const initialHash = location.hash ? location.hash.slice(1) : "";
if (initialHash && tocByHash.has(initialHash)) setActiveSection(initialHash);
else setActiveSection("overview");
onScrollFrame();
