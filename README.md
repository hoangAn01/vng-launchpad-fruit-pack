# Fruit Pack Match — 3D Puzzle Prototype (Car Match Core)

- **Bản chơi thử trực tiếp (GitHub Pages):** https://hoangan01.github.io/vng-launchpad-fruit-pack/
- **Mã nguồn:** https://github.com/hoangAn01/vng-launchpad-fruit-pack
- **Tech stack:** TypeScript + Vite + Three.js (3D low-poly `.glb` + CanvasTextures) + Headless Logic / DFS & Monte Carlo Solver.

> **Lưu ý nộp bài VNG Launchpad:** Nếu cần đổi tên repo theo đúng định dạng `Mã_Builder_HọTên` (ví dụ `LA-999999_Builder_NguyenVanA`), cấu hình `base: './'` trong `vite.config.ts` đảm bảo bản build GitHub Pages vẫn hoạt động bình thường sau khi đổi tên repo.

---

## Gameplay Preview

<p align="center">
  <img src="docs/demo-pack.gif" alt="Demo chọn 3 quả dâu tây cùng loại và đóng gói vào thùng carton" width="680" />
  <br />
  <em>Core loop (Màn 1): chạm 3 sọt dâu tây thoáng lối → bay vào khay 7 ô → đóng thùng carton dán nhãn (<code>PACKED!</code>).</em>
</p>

<p align="center">
  <img src="docs/endless-warehouse.png" alt="Màn Endless Grand Warehouse 6x7 với 8 loại quả, thùng bí ẩn và máng cấp hàng" width="680" />
  <br />
  <em>Chế độ Endless (<code>Grand Warehouse</code> 6×7): 8 loại quả (gồm Táo xanh mở ở Lv 15+), máng cấp hàng <code>x5</code>, thùng bí ẩn <code>?</code> và 2 booster <code>Undo</code> / <code>Magnet</code>.</em>
</p>

---

## Trả lời 4 câu hỏi bắt buộc

### 1. Bạn chọn game nào, và vì sao?
Mình chọn **Car Match – Traffic Puzzle** (Grand Games), giữ **100% cơ chế cốt lõi** (lưới giải tỏa bằng **BFS tìm lối trống ra mép bảng** — không gắn mũi tên cố định — + khay chờ tự do 7 ô + tự động ghép 3 + thua khi đầy khay 7 ô mà chưa match-3) và reskin sang chủ đề **đóng gói trái cây (Fruit Pack Match)**:
- **Đúng bản chất Car Match, tránh lẫn với Maze Out!:** Người chơi chỉ cần tìm sọt có đường ô trống nối ra viền (thẳng hoặc rẽ 90° qua ô trống) để bấm; sọt bị vây kín bên trong bị làm mờ nhẹ để nhìn rõ lớp ngoài – lớp trong mà không cần mũi tên chỉ hướng.
- **Chiều sâu chiến lược rõ rệt:** Khay chờ 7 ô tạo xung đột lựa chọn liên tục — người chơi không thể bấm bừa mà phải nhìn trước 2–3 bước để tránh trạng thái kẹt `2 + 2 + 2 + 1`.
- **Dễ phân biệt & phản hồi đã mắt:** Trái cây khác nhau cả màu sắc lẫn hình dáng (dâu, chuối, nho, bơ, cam…), và khi bấm sọt sẽ **trượt dọc theo đường BFS ngắn nhất ra mép bảng** trước khi bay vào khay và nhảy vào thùng carton gập nắp dán nhãn quả tương ứng.

### 2. Bạn làm được gì, chưa làm được gì?
- **Đã làm được:**
  - Core loop đầy đủ theo chuẩn *Car Match*: thuật toán BFS đa nguồn (multi-source BFS) xác định các sọt thoáng lối ra mép, khay chờ 7 ô tự gom nhóm cùng loại, tách biệt logic đồng bộ khỏi animation (bấm nhanh liên tiếp không lỗi race condition / double-tap), xử lý thắng/thua/deadlock, vật cản cố định và máng cấp hàng (`chutes`).
  - Hiệu ứng 3D rõ ràng: phân biệt sọt lấy được (sáng, nổi viền màu, hơi nhô lên) vs sọt bị vây kín (mờ nhẹ, vẫn rõ màu quả để tính trước), hover preview đường trượt BFS, trượt 2 nhịp (trượt dọc lối trống ra viền → bay vào khay), đóng thùng carton gập 4 nắp có nhãn riêng từng quả + huy hiệu `PACKED!`, rung khi bấm nhầm, âm thanh Web Audio có nút tắt tiếng.
  - 5 màn chơi campaign tách dữ liệu hoàn toàn ra JSON (`public/levels/level-01.json` → `level-05.json`, không cần field `dir` cho từng sọt) và danh sách `index.json`.
  - **Chế độ Endless (`Lv 6..∞`, mở khóa sau khi thắng Màn 5):** sinh màn tự động theo thuật toán Constructive Forward-Peeling kết hợp bất biến Pigeonhole (đảm bảo **100% giải được**, giữ nguyên trần kích thước bảng tối đa `6×7` để gọn trên mobile, tăng dần `chute` queue từ `3 → 4–5` (`[5,4]` / `[6,6]` ở map 2 máng để tổng sọt luôn chia hết cho 3, tối đa 36 sọt ở Lv 17+), tăng thùng bí ẩn `?` từ 2 (Lv 8+) lên `5–6` (Lv 14+), mở khóa Đào ở Lv 7, Dứa ở Lv 10 và **Táo xanh (Green Apple)** làm quả thứ 8 ở Lv 15+, chấm lọc 5 ứng viên bằng Monte Carlo và lưu kỷ lục vào `localStorage`). Có nút `Unlock Endless (Dev)` trong drawer `Solver / JSON` để mentor kiểm tra nhanh ngay mà không cần cày qua Màn 5.
  - **2 booster cốt lõi (`Undo` & `Magnet`) + nút icon gọn nhẹ:** `Undo` (3 lượt/màn, phím `Z`) hoàn tác sọt vừa lấy cùng trạng thái chute/thùng `?` trước khi match-3; `Magnet` (1 lượt ở campaign, 2 lượt ở Endless, phím `M`) hút đủ 1 bộ 3 (ưu tiên quả đang có trong khay và sọt bị kẹt) để đóng thùng ngay. Các nút hỗ trợ, booster và nút chơi lại dùng hoàn toàn bằng SVG icon trực quan.
  - Công cụ **Solver & Level Inspector** (cả CLI `npm run solve` và drawer ngay trên web): kiểm tra hợp lệ dữ liệu, giải bằng DFS + memoization `BigInt` (`removedMask`) + branch-and-bound tìm `Min Peak Tray`, mô phỏng 1.000 lượt random lấy `Random Win Rate`, gợi ý nước đi an toàn ở bất kỳ thời điểm nào, và ô sửa/test JSON trực tiếp. *(Lưu ý: trên màn có thùng `?`, solver biết trước quả bên trong để chứng minh màn giải được trong khi người chơi mở dần theo từng ô kề cạnh.)*
- **Chưa làm được:**
  - Chủ động **không thêm** booster `Shuffle` (xáo bừa dễ vô tình tạo thế vô nghiệm) và `3 ô tạm / Super Undo` (chiếm chỗ màn hình `390×844` và phá bất biến key `removedMask` của solver); chưa có sọt kích thước lớn `1×2` hay băng chuyền động.
  - Chưa có visual level editor kéo thả (hiện chỉnh qua JSON + nút `Load & Test JSON` trong drawer).
  - Chưa nối analytics/playtest log từ người chơi thật bên ngoài.

### 3. Màn 5 khó hơn màn 1 ở chỗ nào? Bạn tăng độ khó bằng cách nào?
Thay vì chỉ phóng to bảng vô tội vạ, mỗi màn thêm **đúng 1 yếu tố mới** và được kiểm chứng bằng số liệu từ `npm run solve` (`1.000` lượt chơi ngẫu nhiên, seed `42`):

| Màn | Lưới | Sọt (Thùng) | Yếu tố mới được thêm | Min Peak Tray | Random Win Rate |
|---|---|---|---|---|---|
| **1. First Box** | `3×4` | 6 (2 thùng) | Làm quen thao tác chạm sọt thoáng lối, vào khay 7 ô, ghép 3 đóng thùng | `2` | `100.0%` |
| **2. Peel the Outside** | `3×3` | 9 (3 thùng) | **Vây kín & bóc lớp:** 8 sọt viền sáng lấy được, sọt giữa bị vây kín cho tới khi mở được đường ra ngoài | `2` | `100.0%` |
| **3. Carve a Path** | `5×5` | 15 (5 thùng) | **Áp lực khay 7 ô + lối hẹp:** tường gỗ đóng 2 bên tạo khoang xếp hàng (6 lối mở đầu), buộc đào sâu 1 nhánh thay vì nhặt cặp bừa | `3` | `43.1%` |
| **4. Supply Chute** | `5×5` | 15 (5 thùng) | **Máng cấp hàng (`chute`) + ngách bên:** chỉ nhả quả tiếp theo khi ô cửa trống; cửa sổ hẹp yêu cầu chừa chỗ khay trước khi mở máng | `3` | `34.4%` |
| **5. The Greedy Trap** | `5×6` | 21 (7 thùng) | **Bẫy tham lam (Greedy Trap):** 5 loại quả, 2 `chutes` và 2 khoang chứa (5 sọt lộ đầu), cặp ngoài dễ dụ người chơi kẹt `2+2+2+1` | `4` | `7.6%` |

Màn 5 khó hơn hẳn màn 1 ở **độ sâu suy luận & chi phí sai lầm**: 5 nước đi đầu tiên đều có lời giải (`5/5` safe moves), nhưng chọn bừa các sọt ngoài rìa sẽ nhanh chóng khóa khay 7 ô, khiến tỷ lệ thắng ngẫu nhiên tụt từ `100.0%` (màn 1) xuống còn `7.6%` (màn 5).

### 4. Nếu có thêm 1 tuần, bạn làm gì trước tiên?
1. **Playtest thật với 5–10 người chơi mới** để đo thời gian suy nghĩ, tỷ lệ thua ở từng màn (cả 5 màn campaign lẫn Endless Lv 6–15) và tinh chỉnh lại số lượng thùng `?` / trọng số độ khó.
2. **Nâng cấp Level Editor kéo-thả trực quan** ngay trong drawer (click đặt sọt/blocker/chute/thùng `?` rồi bấm Solve & Export JSON) để team design tạo màn không cần sửa tay JSON.
3. **Bổ sung haptics trên mobile & đa dạng combo SFX** khi đóng liên tiếp nhiều thùng hoặc phá thùng `?`.
4. **Tối ưu bundle & asset loading** (code-splitting Three.js và nén Draco/Meshopt) cho thiết bị di động tầm thấp.

---

## Hướng dẫn chạy local & thêm màn thứ 6 (không cần sửa code)

```bash
npm install
npm run dev      # Chạy bản chơi thử tại localhost
npm test         # Chạy unit tests cho luật chơi, raycast, khay 7 ô, chute & solver
npm run solve    # Chạy solver đo độ khó toàn bộ các màn trong public/levels/
npm run build    # Kiểm tra TypeScript + build bản production vào dist/
```

**Thêm màn thứ 6 chỉ với 2 bước dữ liệu:**
1. Tạo file `public/levels/level-06.json` theo cùng cấu trúc JSON (mỗi sọt chỉ cần `{ "row", "col", "fruit" }` — hỗ trợ 8 loại quả: `strawberry`, `banana`, `grapes`, `avocado`, `orange`, `peach`, `pineapple`, `apple`).
2. Thêm `"level-06.json"` vào mảng trong `public/levels/index.json` — ứng dụng tự động nạp thêm nút màn 6 mà không sửa một dòng code nào.

---

## Nguồn Asset 3D (CC BY 4.0)

Toàn bộ model 3D low-poly miễn phí được tải về local tại `public/models/` từ [Polyfork](https://polyfork.dev):
- [Strawberry](https://polyfork.dev/asset/strawberry-57b7d5) by Polyfork, CC BY 4.0
- [Banana](https://polyfork.dev/asset/banana-09c206) by Polyfork, CC BY 4.0
- [Grapes](https://polyfork.dev/asset/grapes-e7ddb2) by Polyfork, CC BY 4.0
- [Avocado](https://polyfork.dev/asset/avocado-85f504) by Polyfork, CC BY 4.0
- [Orange](https://polyfork.dev/asset/orange-ea3791) by Polyfork, CC BY 4.0
- [Peach](https://polyfork.dev/asset/peach-100232) by Polyfork, CC BY 4.0
- [Pineapple](https://polyfork.dev/asset/pineapple-bb287a) by Polyfork, CC BY 4.0
- [Wooden Crate](https://polyfork.dev/asset/wooden-crate-e46521) by Polyfork, CC BY 4.0
- [Apple](https://polyfork.dev/asset/apple-b15012) by Polyfork, CC BY 4.0 (recolored to green at runtime)
