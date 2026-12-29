export const EXT_RELEASE = {
  version: "4.7.0",
  useCws: false,
  downloadUrl: "./downloads/bell-wallet-extension-v4.7.0-cws.zip",
  downloadUrlNested: "../downloads/bell-wallet-extension-v4.7.0-cws.zip",
  cwsUrl: "https://chromewebstore.google.com/detail/bell-wallet-%E2%80%94-post-quantu/nbihnhhdkneabolflcnmnhfikfjccifj",
};

export const WALLET_CONFIG = {
  "version": "4.7.0",
  "rpc": "https://soroban-testnet.stellar.org",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "walletId": "CBWKKMSENIXTSM7SO2TXOD3H6WBAD7WDRWTVCAREPHPKLVMPB3ROVLTS",
  "wasmHash": "b13a65f85e8e09539567cd77bdd38398144bbe285592d63cbe5178032c63de36",
  "yieldPoolId": "CB5OTM5CDXHPX5YQGMO6ESHKWI6LWBS2CQMGAAAZ5WE3HOOYBBPJEO6F",
  "yieldPoolWasmHash": "2e4464f9e65ec2e585a2cd121be7a74f6f2f997197c733fa9602e2c3904b2dbe",
  "swapRouterId": "CAJITF73MKY5NWYTIL7FOJ3UGK2MJ25IKRHZMCWTOV3UWADNGHTO2NKR",
  "swapRouterWasmHash": "7e7d9832b20c0c96dc608dec0b7306bda0b9299293ece40272c892478abfcf09",
  "nativeSac": "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  "circleUsdcSac": "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  "labeledTxs": [
    {
      "step": "v401_upload_wallet_wasm",
      "hash": "afd2595c9ba94c145b52fde53753865761e4cef2b0b8f4c265a2222ef2d8e0ef"
    },
    {
      "step": "v401_deploy_wallet",
      "hash": "3f051678fd3bad9830c73b1c05e3daacf296d0e6600e7e251d0291d01fd01b93"
    },
    {
      "step": "v401_init_shielded",
      "hash": "2ec040c29e2e6f78cd9950ec404f797e1ae9c574458673ee1a0d1ba1167c9d30"
    },
    {
      "step": "v401_deposit_25_xlm",
      "hash": "2834d3ced35dd7ebbb1f2179dde1a5c1d580d43b37e3d87a5620c0e0f5f94c0f"
    },
    {
      "step": "v401_set_usdc_asset_limit",
      "hash": "2b205575b852b436f91069a9cfb1708d66e766c5725c0cae00e7640c3fe0d64d"
    },
    {
      "step": "v401_set_yield_adapter",
      "hash": "e7bf70bdcdff2e173ce9a82940a96b9e04869ae6d2cbde097856ddfd08c1b5f5"
    },
    {
      "step": "v401_yield_deposit_4_xlm",
      "hash": "053295b48561c8fdadd8e53d64ad5cd97726a8e7845ba2eba555fc133df21713"
    },
    {
      "step": "v401_yield_recall_4_xlm",
      "hash": "335b9eba8adf48bae6e38f49ca83cc679063cba126d63b0da2f10967db098885"
    },
    {
      "step": "v450_set_swap_router",
      "hash": "7d841c4249b4635ae7e260877602d8fa2b3b7e0e1dbe1abc6783a3166364240e"
    },
    {
      "step": "v450_set_undo_delay_6",
      "hash": "e7daeabb33b67a6fb1ac110a1bc88da406c6aff369b2afb407d0137cf7fd2521"
    },
    {
      "step": "v450_queue_pending_send_1xlm",
      "hash": "554da746d1776bf7de7c69063b82f9dcd1b592d9e8ecc5596bdd407a76ea1a48"
    },
    {
      "step": "v450_cancel_pending_send",
      "hash": "b7bac04117f81945110191f06404b699d92772911cfd32353411133d67337b23"
    },
    {
      "step": "v450_reset_undo_delay_0",
      "hash": "8b38ab5962dd877d236e2db0f4e9b13ae2dea5eaeb28c8e01f2111af863bee96"
    },
    {
      "step": "v450_set_duress_key",
      "hash": "919ba8faa95f771f94918a4b4dc8bf33cf0d8ee578cc9ff392edf6aca3126a15"
    },
    {
      "step": "v450_clear_duress_key",
      "hash": "a00b1a22b006f90b4e7dfee67501b7a04bd5dabc15bfab5f81cd22c2a40d98ca"
    },
    {
      "step": "v470_set_swap_limit",
      "hash": "c6c28d498ac0e442942c12ba83cbece3db431f63711d3d159520d0333763acc9"
    },
    {
      "step": "v470_propose_upgrade",
      "hash": "e20fcc4850c26c2c6035a66adc382017cc63928b59484dbfef9a5031e0da45f3"
    },
    {
      "step": "v470_cancel_upgrade",
      "hash": "e9bcf0a2e8f6e45569d7eb766172d8056cb1149eb71dab412acb5d8b59ddb0e7"
    }
  ],
  "yieldTxs": [
    {
      "step": "v401_set_yield_adapter",
      "hash": "e7bf70bdcdff2e173ce9a82940a96b9e04869ae6d2cbde097856ddfd08c1b5f5"
    },
    {
      "step": "v401_yield_deposit_4_xlm",
      "hash": "053295b48561c8fdadd8e53d64ad5cd97726a8e7845ba2eba555fc133df21713"
    },
    {
      "step": "v401_yield_recall_4_xlm",
      "hash": "335b9eba8adf48bae6e38f49ca83cc679063cba126d63b0da2f10967db098885"
    }
  ],
  "vaultOs": {
    "version": "1.1.0",
    "abiVersion": 1,
    "kernelId": "CBIJR25ECCD3QXLBXW34I4BRYMPTAHSOLG46QGBWRWWAYVYV2IHDD72U",
    "kernelWasmHash": "0de714c81ba2302e84380d7b52bcd6253984e09f5b0a1e176126e333a3795464",
    "registryId": "CCP6DIEIX6FMFJAMUTHHWNMZAAZ7HXLWUVI3NYXS7YA6MRWQ7VMBGVPD",
    "registryWasmHash": "b4319c2a773f0e241ff57821f5ca88cd766fe4fc502026d918d7e2ac542cfdd9",
    "modules": {
      "adaptivePolicy": {
        "id": "CDUK2UQPOCNWSBQM5WAVQ66WX57NCHK2ZPZQFZK57D4A7QFJJWLFR5D3",
        "wasmHash": "e5d842baf4544606f3a3b0949636ab8394446b2013ecca9f09e91cff7474fe30",
        "version": 1
      },
      "canaryGuard": {
        "id": "CC5NKVNLQG4VR5V7L6VNRY6OUBV3XAIFOZ7IPPH46CX53TVDPDRLVNQQ",
        "wasmHash": "f6bfdc00ab3911b1067230106154bb25efe00678330b1764a64876d2f2e5e81a",
        "version": 1
      },
      "agentEscrow": {
        "id": "CDQH37F6UGZ3ZGKVRZVW7GP5RO4YYOUKW3HUEWCIO2UGNW7PISUVILMC",
        "wasmHash": "aa8f854c8ebfc3b17a92e9d73b190272dd44d8536ca483d7010388c26b2ece1d",
        "version": 2
      },
      "passkeyValidator": {
        "id": "CBTXWQBZ4SVGZ4LF3YFMJLXI3V4SLU4LPY5VCAY2MHLAQOJLST7FZ3ZI",
        "wasmHash": "f8f4f23fcc735cf0fee569a6edc90fbbe3b3d2241422c3b6af0e5c14819bbf55",
        "version": 2
      },
      "velocityGuard": {
        "id": "CAGYREVM2EFUEKGYQKZME2LRLK42JDXNDAQREAKK7QUB4RI4ZL42OVDI",
        "wasmHash": "7a487a555b977017f946b24bd3542f27136da831f0fd50df204ec6924317a53b",
        "version": 1
      },
      "gasSponsor": {
        "id": "CA55LJQZGXMOMSTHLJPRSW3O6SE72ER7JNYOOSHYCRTEFPMJJMFSYXLB",
        "wasmHash": "0a12d4d504d5a24abbc8ddcb14e7a960e39bb6d2bc0b1d17e4343d8a44701b13",
        "version": 1
      },
      "moneyPipes": {
        "id": "CBHFVOSYJG7S5JYYNAR2CMSKVCQB6Y5LRBQ4TIFRXTRGP5VY522ZOTVQ",
        "wasmHash": "40cf6cef6195095c4822c9160ac6f0ddb26da161142257d2ccf3959a8155ed66",
        "version": 1
      },
      "socialRecovery": {
        "id": "CDK7ABGJW2F23MRRQYLTAG3F6DV6B5TNLONH2S34LZIMVKMKZLIUC6LK",
        "wasmHash": "fc1deac10d38f4fc3af0f7836b27a562a2ac18b0527732a1abce8936a5e3331d",
        "version": 2
      },
      "agentEscrowV2": {
        "id": "CDQH37F6UGZ3ZGKVRZVW7GP5RO4YYOUKW3HUEWCIO2UGNW7PISUVILMC",
        "wasmHash": "aa8f854c8ebfc3b17a92e9d73b190272dd44d8536ca483d7010388c26b2ece1d",
        "version": 2
      },
      "agentEscrowV1": {
        "id": "CCLFWJRPYZJU6N3GIDRJSH7LJBAN6ZI3CBC5DRV6YJ4RJ26HTPQCVAJI",
        "wasmHash": "45239c7b734989bb9fa95bb3157707254032e6fc71994b5e6c8074c4d0380c33"
      },
      "timeCapsule": {
        "id": "CBLVCXEVJJERANVNX3BKIOZDSMNN7NQSMMVXDJ3QJJQHGCCNVHORNRR7",
        "wasmHash": "0103f8bff15077ca58335315bf92eabeffa41d7448ba9695a3eaf218353103d9",
        "version": 1
      },
      "teamTreasury": {
        "id": "CAH2WKQVGMVPCITEICHWBOTO4LZONAYW7MROCCPOXCH6COTJZF44QUD7",
        "wasmHash": "6dd5f6f711778b27a5454caabab219733415003bff6bd5ac1dc4210a8ee77318",
        "version": 1
      },
      "passkeyValidatorV1": {
        "id": "CARHNE2LTWHMSVTXBLNTUMBJUNGYEF6DT2X5VM5WZLK4ZFFNGPMFZ6YK",
        "wasmHash": "650df33666d8824d8d7d214ae93ae8d13bd00a7ef8372316fd7366a69f5f6214",
        "version": 1
      }
    },
    "labeledTxs": [
      {
        "step": "vos_registry_upload",
        "hash": "d5738d83a0956b2d8586a754a6d1c93e8bc1ca7e73aecb0240e9f49b9a15f76d"
      },
      {
        "step": "vos_registry_deploy",
        "hash": "4a0506991182e64eb8d9a4b540710f33488e960a399806a06176c2f153ed1f78"
      },
      {
        "step": "vos_adaptive_upload",
        "hash": "09bef04a3d6c22479279c733915c67a9782d8cd3a3379c3f17f0d79332ac6809"
      },
      {
        "step": "vos_adaptive_deploy",
        "hash": "1f2e8e4b2101a4365415f9657334914d6f063d93aedd6aecbd9046ba563c7656"
      },
      {
        "step": "vos_canary_upload",
        "hash": "ff3ffb38b3ce3e5ae644a877a12341b407e0cf30cfa35761a65868a53c295bc7"
      },
      {
        "step": "vos_canary_deploy",
        "hash": "102e775fa6d7677a5fa0394e3b08ca643c401d461b42837e0698928e56afb18f"
      },
      {
        "step": "vos_kernel_upload",
        "hash": "0de7f703002e05973f380655f3b8887c55618eecd8b861596d445120d9bcb7f2"
      },
      {
        "step": "vos_kernel_deploy",
        "hash": "6f3206c2ed1a48fd4fced7d88add2bf22c67bc46d3e7b298cf149be6bf183561"
      },
      {
        "step": "vos_registry_init",
        "hash": "bd15db16720e436f00b6c431454b26afb67d0dbce75a156b10783fe58d1eb327"
      },
      {
        "step": "vos_register_adaptive",
        "hash": "451e8b281546c68b8bce6758dad60d39588ea0c9ce9468a06edc98e7ebdb2f03"
      },
      {
        "step": "vos_register_canary",
        "hash": "598166c39fc84dca162617747694d036ba48092c88399f5d40cfb435e53a610b"
      },
      {
        "step": "vos_kernel_init",
        "hash": "d2419afd2a3c2a0596dd9c48099da38f93d893880384884d705023960b1993ca"
      },
      {
        "step": "vos_deposit_20_xlm",
        "hash": "7f9b68dcc935530ee6fbed8b13e963d56737277914f5c3937b883cd8ff064da0"
      },
      {
        "step": "vos_install_adaptive",
        "hash": "559eef586bd08810106f06042769bf397b2cf7e4050d8b5ceaa698a6c43e2f11"
      },
      {
        "step": "vos_install_canary",
        "hash": "67beeaad08ffeed7960dca70f3eda46441cfc55dcc87a281553c322deb49b24b"
      },
      {
        "step": "vos_queue_6_xlm",
        "hash": "e90d9cdd426f4cf203c53b5bec23fe4516a6479f5c95ba2c3eab58683d6be448"
      },
      {
        "step": "vos_cancel_pending",
        "hash": "815f843277e481f3e32c9fe12e71e9f724daf45d533c7511263603be2f5ae193"
      },
      {
        "step": "vos_trigger_canary",
        "hash": "6a930d91b5cd2702653a1934c9be73aa18f68823dca39f7dc3757f58e58b727f"
      },
      {
        "step": "vos_unfreeze_pq",
        "hash": "6a2a1aadce30bc50e87187731353bf6c968bee9cecc3643fe0bee443cd4e8fcf"
      },
      {
        "step": "vos_propose_upgrade",
        "hash": "e9772b738ab865ae0d7f3117305ca7fa3186a3f3380d8b32586f8215ae9185e5"
      },
      {
        "step": "vos_cancel_upgrade",
        "hash": "d7a422d5abfbaa326c850cb8c26c5418353f4335bdd06c70c3f96f8d356afc79"
      },
      {
        "step": "vos_escrow_upload",
        "hash": "e882e3873c4a5e4e77ef40c7e5c338db84bb6f0e2991d47c78cf0ebcb23382e9"
      },
      {
        "step": "vos_escrow_deploy",
        "hash": "1f6b008110121e229a28ff54d321fcd137b8b152ab792d53fa7ff2575ee0991d"
      },
      {
        "step": "vos_passkey_upload",
        "hash": "4ecf5942203aeba49cb52e1b65a801e23d401463c2cda4de5fc381be2fb6b839"
      },
      {
        "step": "vos_passkey_deploy",
        "hash": "f6bd926ff45b975c863d8b81cc8e0d41173bc43a4b6f52871676b41c3b237004"
      },
      {
        "step": "vos_velocity_upload",
        "hash": "16e656b0e6339e33d104c20f2537bbeff997a5a2d8a6de1daf2022ab31c14b20"
      },
      {
        "step": "vos_velocity_deploy",
        "hash": "ee17ea7343466ca543cf85963eea3c177deef960c3fea1e86b4cf48818519860"
      },
      {
        "step": "vos_register_escrow",
        "hash": "de468e5bf805cdc2005c8d6c10146327d272558c6e4c04c4b75bb5ba89046afc"
      },
      {
        "step": "vos_register_passkey",
        "hash": "d3d4b18f8ed7a4d706478792939db2210cb3239276e3ee3b929d336b8c46e5bc"
      },
      {
        "step": "vos_register_velocity",
        "hash": "806b91cb131368f1c7ffc27437de545d8c5af0528f23d89b1b9f5bce4514640a"
      },
      {
        "step": "vos_plugin_sandbox_deploy",
        "hash": "e586199386c84af74a1dc37b645f5c8bc3b486eec8e09dbfbfb33248abd8d3ac"
      },
      {
        "step": "vos_plugin_sandbox_init",
        "hash": "51d95379fc41a82e01349ea3e15c2414d80e40e27f3c266de76e3808630c403f"
      },
      {
        "step": "vos_plugin_sandbox_deposit_10xlm",
        "hash": "2d4a603f8c216fff5465d65d12aa6cf765c0a2e908738ae29cbdeac93be40a30"
      },
      {
        "step": "vos_sandbox_install_velocity",
        "hash": "6b98056206ba97901a270bbd49a3bc3a54c9b656545b852c38bd9f1f8c415756"
      },
      {
        "step": "vos_sandbox_install_passkey",
        "hash": "f13d0358bbcabfa4ef4770ca2be3a2d04b58d5d0889622d530ee6d6fe419d247"
      },
      {
        "step": "vos_sandbox_install_escrow",
        "hash": "a98853ab3802d242770a7712bafa56b926928626bd86213975d24b4773ee6a07"
      },
      {
        "step": "vos_sandbox_set_escrow_cap",
        "hash": "43bf489c8d20963254db605fa08ae5921cd71ae75abc8cf52c8b4ff6dc9e8c66"
      },
      {
        "step": "vos_sandbox_set_agent",
        "hash": "6ef5046b6ae8981567600d94721a48156ff0dd92978cc81c634b9df3f000384c"
      },
      {
        "step": "vos_escrow_propose_2xlm",
        "hash": "9b0ddf37c22368c360b5f36354583917e7a089c7656844bce036c660dfc224f8"
      },
      {
        "step": "vos_escrow_dispute_refund",
        "hash": "04f0f563c127d0fbad7a7758667ecbe6ec03094aba2942a01f864c3a4980e66f"
      },
      {
        "step": "vos_escrow_v2_upload",
        "hash": "76f771804fed2c4dc6c4c785f67cb7e93906819b85989b935dc4c9cb53f49a18"
      },
      {
        "step": "vos_escrow_v2_deploy",
        "hash": "708dded7da3ca4e3f4ded268bc5dff26a11f36499cec337d469ac4fa1c6f1125"
      },
      {
        "step": "vos_gassponsor_upload",
        "hash": "751ad61e94f644720fb5e265df28299256ccf288f1e0b2ad887ebc872d8875dc"
      },
      {
        "step": "vos_gassponsor_deploy",
        "hash": "b740bb2dc295f4140e434b975d41c2610af8c6fc694cad08af1c423fd51b8880"
      },
      {
        "step": "vos_register_escrow_v2",
        "hash": "aa8e4cfb149180141dd552ac725002173d3e6a8b929a9171fee789661a384727"
      },
      {
        "step": "vos_register_gassponsor",
        "hash": "074884731958393d1357636ad0f14031f3a35f271e10883f5f36a1edacedebe6"
      },
      {
        "step": "vos_ab_sandbox_deploy",
        "hash": "5be19d152d6d4f57bcaae60deb8f345717a610f2b1108de35bd67eb94bd3bdd6"
      },
      {
        "step": "vos_ab_sandbox_init",
        "hash": "62b2936ac8610be97a2c8045a3def104e831db158b9a52df6575b271d33fc0d9"
      },
      {
        "step": "vos_ab_sandbox_deposit_10xlm",
        "hash": "5ca4d65dc8c439e003ce50e79ae8ae3f9b0e4a3499c4c24d8d61c7bd74994feb"
      },
      {
        "step": "vos_ab_install_escrow_v2",
        "hash": "81eb010823cf5d30552b59fd9aa9f4efef2d2c54281d7275942569fec1e793e7"
      },
      {
        "step": "vos_ab_set_escrow_cap",
        "hash": "2d2e417ac47fa8b3a369f33920e70d57148d14de5124c303d8146c2b59bc8edc"
      },
      {
        "step": "vos_ab_install_gassponsor",
        "hash": "2179ac8403d81756dddec7db863ab5711c5ff08eed0b4467a5c92c9a22d65ed9"
      },
      {
        "step": "vos_ab_set_gassponsor_cap",
        "hash": "8363f65a52e7e42b0f9b46bf88868c761c3386dd0b16d879e2bde14be99ae7ef"
      },
      {
        "step": "vos_ab_set_agent",
        "hash": "abd532b723cea18ba0399cf5392586277e8476b9f5cfb7744fcd98abe92f3582"
      },
      {
        "step": "vos_ab_merchant_stake_5xlm",
        "hash": "ea67b4b21a41c8b38fa8c65da1d84f4ea46f78d8ebd5b4a5a8d11c180a515fdf"
      },
      {
        "step": "vos_ab_propose_bonded_2xlm",
        "hash": "8054215db3cc393888b85cfc11f608e784042dbd3c04ca37086f7911027d9a6a"
      },
      {
        "step": "vos_ab_dispute_slash",
        "hash": "f708ea6f37fd104c3c99c1718804055cc9ed13d623173c3a69cb5547a23381a2"
      },
      {
        "step": "vos_moneypipes_upload",
        "hash": "068c02ec5599cfaab8dab1160991420bdc9008621b2d6c5966d0160085a91091"
      },
      {
        "step": "vos_moneypipes_deploy",
        "hash": "dba2920db8b5f91d681c0c2c7006bf93691c9d874d675d1ccf5a709ea79b5a8d"
      },
      {
        "step": "vos_socialrec_upload",
        "hash": "6128d7e0b9ab3196207a524f189e9e0c88b5f43a066fdf3bb194198e56c3673b"
      },
      {
        "step": "vos_socialrec_deploy",
        "hash": "68111f9a1d60d7e4ee098ff0a20ca9cd2aeac2d1e687d6e2a5658761c98feef9"
      },
      {
        "step": "vos_register_moneypipes",
        "hash": "950c4380be50559d9e6bfe0f7c7e30efc84cdeb542bacbbda6ad6431292b881b"
      },
      {
        "step": "vos_register_socialrec",
        "hash": "fe0be74988dc98cb3693eefa4a8726d30ea77be6e7cd058b5168705171a4626e"
      },
      {
        "step": "vos_c_sandbox_deploy",
        "hash": "2020971c9cded720d628b59acfd42282c759608ed2552750dab0fa0ebd7d8158"
      },
      {
        "step": "vos_c_sandbox_init",
        "hash": "f7b30ce781e475283e4e931c61a459386e852659a1515e1f0d1a67d1fa146a80"
      },
      {
        "step": "vos_c_sandbox_deposit_10xlm",
        "hash": "319c2dae89d86bd279c24364fa80fa2e8d3b0234a44adf890cfc8325841e45f6"
      },
      {
        "step": "vos_c_install_moneypipes",
        "hash": "f04f62026c62000455c8ca5f4ab3c47d95e88583ae11929b154533bdf98f01b8"
      },
      {
        "step": "vos_c_set_moneypipes_cap",
        "hash": "a9cafc61508c396834d7be745327e630b312fdef7dac2d4bf2985cc807a073de"
      },
      {
        "step": "vos_c_install_socialrec",
        "hash": "9257ab59cda37d7353e9e715f6edd1f5f3c923fe0facc10583458090685d7782"
      },
      {
        "step": "vos_c_create_pipe_1xlm",
        "hash": "6f03d76560f455ed6adcbc4960143e1afdb5fa8832ee5dced411d6e5afbb31eb"
      },
      {
        "step": "vos_c_trigger_pipe_keeper",
        "hash": "4edd73a3929321d2868ae5e1fdef7dd4e1511b5e21f7b709f3571febd502b67f"
      },
      {
        "step": "vos_c_rec_propose",
        "hash": "2667055c76e2676f3ff7baa52307a546418ec8546d85b4b715f73aacd950615b"
      },
      {
        "step": "vos_c_rec_approve",
        "hash": "b0453fc9a33a97d1b2328df145516fca7186c22f724b1a4fa00bcf02e4c0427e"
      },
      {
        "step": "vos_c_guardian_freeze",
        "hash": "94c9ebf1255d2cf5f996820b19dc094725776bd77898ade8f2bd465d18dc7d92"
      },
      {
        "step": "w1_registry_upload",
        "hash": "60bc564b02723d461ec0a9b9c495afb109b43d3cf11316251feaf180e6d3472f"
      },
      {
        "step": "w1_registry_deploy",
        "hash": "d2788a12f208b3b7c97bd95c55e3225df6200ba838597b4f8a693b5716d2f445"
      },
      {
        "step": "w1_kernel_upload",
        "hash": "25164516ec97b51c381654db6b0ea18fb27fc3a9a1caf20a58222da6f9187691"
      },
      {
        "step": "w1_kernel_deploy",
        "hash": "f159b509d7c78dbd9e8a1c21c1a2254f9c1bd8ec960c5d1db3b5ccd445164e45"
      },
      {
        "step": "w1_registry_init",
        "hash": "20cd05e4acadaf8f98285cf2bc1a4959ed6d0443b42aef3c22c7df2203367d8c"
      },
      {
        "step": "w1_adaptive_upload",
        "hash": "8e7ea762e25898204fbcc2a60e0d120b1d1091aefaafa23d5cc8b304c73a2ee5"
      },
      {
        "step": "w1_adaptive_deploy",
        "hash": "d9d7be092755b4e57e4b121fb415ac6e33f874fc6580996be7c0f3a2341aba42"
      },
      {
        "step": "w1_adaptive_register",
        "hash": "0230c8132962217d8071d56a6261b6d54e2babba3c741986e286fb9ded53f711"
      },
      {
        "step": "w1_canary_upload",
        "hash": "e3966ee6aff5ee9021af7714ba602197a572937bcc1a1c0e0a05fa30779f0025"
      },
      {
        "step": "w1_canary_deploy",
        "hash": "9eaaf6788bcacb9f0512fefc9a8b89e5375693ba2e81bdef57a8ef313befc75a"
      },
      {
        "step": "w1_canary_register",
        "hash": "70020d3e97a0397c9ff4d911c96971f6c28550b1743032641c23f6971188884c"
      },
      {
        "step": "w1_escrow_v2_upload",
        "hash": "245ec27dca9245d7168cecbaf867fcd80874cd60fc03d6d0b688fa8dd51e31b5"
      },
      {
        "step": "w1_escrow_v2_deploy",
        "hash": "e483ec117e0861e05f44105f2db0e14904e350d6445e3cd871f4bb4b8e911732"
      },
      {
        "step": "w1_escrow_v2_register",
        "hash": "6a694e24c7f54de22d785bbc8faa3740ff82cfad415c93a07a76929f934913a4"
      },
      {
        "step": "w1_passkey_upload",
        "hash": "0840b9d59870118a5e8ad0e2ae06ed2a6ff061d6f85825906382c7ecc89bdc41"
      },
      {
        "step": "w1_passkey_deploy",
        "hash": "9621be48f33dcaba885aa0c960ca43f82d9ff14d2cdefcbe6d85ad8457f11428"
      },
      {
        "step": "w1_passkey_register",
        "hash": "70c1dbfa62a23d655ce7f5f21cdf35b65b01db3298661c4d6f9713dd6fb9243d"
      },
      {
        "step": "w1_velocity_upload",
        "hash": "557a48707ec57697a67b024808ea64389c645ec82a118d89becdac60575ef895"
      },
      {
        "step": "w1_velocity_deploy",
        "hash": "dc9e0e30c29a35b6a319e028dbf609bf7056270651f9023416c56a25a30c6bbc"
      },
      {
        "step": "w1_velocity_register",
        "hash": "6bc10b0d043bb74202c275194952474b40d98f223427a3ba4e825f549c22bff7"
      },
      {
        "step": "w1_gassponsor_upload",
        "hash": "0573f8c9bc13a7d8c6922b18baff886aa28defebc5719f1d07390159c88336a7"
      },
      {
        "step": "w1_gassponsor_deploy",
        "hash": "89788e6bf3d2f1510737aa4d1884e38262e92841d08f42d86c86e3a1eeb6294b"
      },
      {
        "step": "w1_gassponsor_register",
        "hash": "778c969706ce37dfe80cfba35aa53f170b950541fe53025a043a1d7010838b69"
      },
      {
        "step": "w1_moneypipes_upload",
        "hash": "3870b737980bcd0aa3ed252979dd079615ea331cf14f8b38c790baf3d387ec86"
      },
      {
        "step": "w1_moneypipes_deploy",
        "hash": "76c9ecd488cff136b313c6a377bcb1276179cf42df10d1781fb2ce87f8358028"
      },
      {
        "step": "w1_moneypipes_register",
        "hash": "739ce53672d697d514ef9dc7caf468acd4176ee367c29bb432f1c98d21755b53"
      },
      {
        "step": "w1_socialrec_upload",
        "hash": "ee4932c485e4d4e9f3ca0336f77acd32ede366f37e3dfe37b99c6f38ea379ae0"
      },
      {
        "step": "w1_socialrec_deploy",
        "hash": "d7496135a11fb602d27a36124c461197aca4ae22e2c90efb22d5108a207a4f9d"
      },
      {
        "step": "w1_socialrec_register",
        "hash": "3647e3da3a870dca9dbc30d7199592a079e18880465e631400995b9ed57af21e"
      },
      {
        "step": "w1_kernel_init",
        "hash": "601a5302badb26867df61b46cd5f1d193bcb99daf2153900ebaa0873ade61a15"
      },
      {
        "step": "w1_kernel_deposit_1xlm",
        "hash": "b0cf2a684b2b1cd423e69c87bfc2a7090b3dd285cc98a6743011d3712e9b3804"
      },
      {
        "step": "w1_install_velocity",
        "hash": "5b3f870b45775a7eee43772ddb1b031b07cf39129aa5c8305c7f93b2989c54bd"
      },
      {
        "step": "w1_install_moneypipes",
        "hash": "d8693f56ee72de48adf1881fa2f2317d93ee887b40af0c393c5b27f7420da51f"
      },
      {
        "step": "w1_install_escrow",
        "hash": "5cd263eb0f25d4f88cb1c6530fffbc775c8af9cf425b17d5ea5cf3b977fa6996"
      },
      {
        "step": "w1_cap_moneypipes",
        "hash": "a2bc23a414e7392b5861d6e5072964f5e16f36888185f385bd8c7b3cabc5c9be"
      },
      {
        "step": "w1_install_socialrec",
        "hash": "5d604780334e8f9fe8858a9bc3cb8a4b67c829c2bc7a04ece666dd334866f93b"
      },
      {
        "step": "p3_timecap_configure",
        "hash": "ca9ef66b2eb9e76dbfcb73f4b213e746e73b5329dbee30d7c142058d00e5175d"
      },
      {
        "step": "p3_treasury_configure",
        "hash": "13f79e37a804a4da9cf1719ba1534c128a87f969d4cffc7364b04939b6fdc3fc"
      },
      {
        "step": "p3_treasury_propose",
        "hash": "b3b3f9034bcaddbbfe375d4e0ff059672046ea75b97aba0f33db840b72a674da"
      }
    ],
    "pluginSandboxId": "CA2UPBMLRRGJ56AOQSXLJGYPHMG3J24PR7U6WUAUUIAAVQWCWUUNAUWY",
    "abSandboxId": "CBJ5K3G67GK7WUIGH47CV6M5Z4RPHTGPKJ6XCZGVQQLQAWCKO5YN7T27",
    "cSandboxId": "CABXJ4XZMMI4YBMAGZPITKDQRKXX5RRAHW5D7KTHQNZR4DX5KN4SDDYP",
    "p3SandboxId": "CBNWUMDK4BB7ONZN4XV7GDJU4ANFCK4DFNDWI6RY3CS2KRSUX6ID6GBP"
  }
};
