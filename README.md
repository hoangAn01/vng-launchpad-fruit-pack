# Fruit Pack Match — 3D Puzzle Prototype (Car Match Core)

- **Bản chơi thử trực tiếp (GitHub Pages):** https://hoangan01.github.io/vng-launchpad-fruit-pack/
- **Mã nguồn:** https://github.com/hoangAn01/vng-launchpad-fruit-pack
- **Tech stack:** TypeScript + Vite + Three.js (3D low-poly `.glb` + CanvasTextures) + Headless Logic / DFS & Monte Carlo Solver.

> **Lưu ý nộp bài VNG Launchpad:** Nếu cần đổi tên repo theo đúng định dạng `Mã_Builder_HọTên` (ví dụ `LA-999999_Builder_NguyenVanA`), cấu hình `base: './'` trong `vite.config.ts` đảm bảo bản build GitHub Pages vẫn hoạt động bình thường sau khi đổi tên repo.

---

## Trả lời 4 câu hỏi bắt buộc

### 1. Bạn chọn game nào, và vì sao?
Mình chọn **Car Match – Traffic Puzzle** (Grand Games), giữ **100% cơ chế cốt lõi** (lưới giải tỏa theo hướng thẳng + khay chờ tự do 7 ô + tự động ghép 3 + thua khi đầy khay 7 ô mà chưa match-3) và reskin sang chủ đề **đóng gói trái cây (Fruit Pack Match)**:
- **Chiều sâu chiến lược rõ rệt:** Khác với tap-away đơn thuần, khay chờ 7 ô tạo xung đột lựa chọn liên tục — người chơi không thể bấm bừa mà phải nhìn trước 2–3 bước để tránh trạng thái kẹt `2 + 2 + 2 + 1`.
- **Trải nghiệm chạm mượt, ít rủi ro kỹ thuật:** Input `tap` raycast xuống mặt lưới `y = 0` phản hồi tức thì trên cả chuột lẫn cảm ứng, tránh được rủi ro kẹt góc/xuyên tường khi kéo polyomino như *Block Out!*.
- **Dễ phân biệt & phản hồi đã mắt:** Trái cây khác nhau cả màu sắc lẫn hình dáng (dâu, chuối, nho, bơ, cam…), và mỗi bộ 3 sẽ nhảy vào thùng carton gập nắp có dán nhãn loại quả tương ứng.

### 2. Bạn làm được gì, chưa làm được gì?
- **Đã làm được:**
  - Core loop đầy đủ: kiểm tra đường thoát thẳng (raycast 4 hướng), khay chờ 7 ô tự gom nhóm cùng loại, tách biệt logic đồng bộ khỏi animation (bấm nhanh liên tiếp không lỗi race condition / double-tap).
  - Animation đóng thùng carton 3D (mở hộp → 3 quả bay vào → gập 4 nắp hộp → nhãn quả + huy hiệu `PACKED!` + hạt văng → trượt ra ngoài), kèm hover preview đường thoát, rung/đỏ khi bấm nhầm sọt bị chặn, và âm thanh Web Audio có nút tắt tiếng.
  - 5 màn chơi tách dữ liệu hoàn toàn ra JSON (`public/levels/level-01.json` → `level-05.json`) và danh sách `index.json`.
  - Công cụ **Solver & Level Inspector** (cả CLI `npm run solve` và drawer ngay trên web): kiểm tra hợp lệ dữ liệu, giải bằng DFS + memoization `BigInt` (`removedMask`) + branch-and-bound tìm `Min Peak Tray`, mô phỏng 1.000 lượt random lấy `Random Win Rate`, gợi ý nước đi an toàn ở bất kỳ thời điểm nào, và ô sửa/test JSON trực tiếp.
- **Chưa làm được:**
  - Chưa làm các booster của bản gốc (Undo, Magnet, Shuffle) và các cơ chế nâng cao hơn như sọt kích thước lớn `1×2`, băng chuyền động, hay cửa hầm ẩn màu.
  - Chưa có visual level editor kéo thả (hiện chỉnh qua JSON + nút `Load & Test JSON` trong drawer).
  - Chưa nối analytics/playtest log từ người chơi thật bên ngoài.

### 3. Màn 5 khó hơn màn 1 ở chỗ nào? Bạn tăng độ khó bằng cách nào?
Thay vì chỉ phóng to bảng vô tội vạ, mỗi màn thêm **đúng 1 yếu tố mới** và được kiểm chứng bằng số liệu từ `npm run solve` (`1.000` lượt chơi ngẫu nhiên, seed `42`):

| Màn | Lưới | Sọt (Thùng) | Yếu tố mới được thêm | Min Peak Tray | Random Win Rate |
|---|---|---|---|---|---|
| **1. First Box** | `3×4` | 6 (2 thùng) | Làm quen thao tác chạm, vào khay 7 ô, ghép 3 đóng thùng | `2` | `100.0%` |
| **2. Clear the Lane** | `4×4` | 9 (3 thùng) | **Thứ tự mở chặn:** sọt ngoài chắn sọt trong, buộc gỡ từ ngoài vào | `3` | `100.0%` |
| **3. Watch the Tray** | `4×5` | 15 (5 thùng) | **Áp lực khay 7 ô:** 4 loại quả cạnh tranh chỗ, bấm dàn trải dễ tràn khay | `3` | `40.3%` |
| **4. Supply Chute** | `5×5` | 15 (5 thùng) | **Thùng gỗ chặn cố định + 1 máng cấp hàng (Chute):** chỉ nhả quả tiếp theo khi ô cửa trống | `2` | `20.6%` |
| **5. The Greedy Trap** | `5×5` | 21 (7 thùng) | **Bẫy tham lam (Greedy Trap):** 5 loại quả, 2 máng cấp hàng, nhiều cặp lộ sẵn dụ người chơi làm đầy 7 ô nếu không mở đúng nhánh | `3` | `15.4%` |

Màn 5 khó hơn hẳn màn 1 ở **độ sâu suy luận & chi phí sai lầm**: 7 nước đi đầu tiên đều có lời giải (`7/7` safe moves), nhưng chọn bừa các cặp dễ thấy ở viền sẽ nhanh chóng khóa khay ở `2+2+2+1`, khiến tỷ lệ thắng ngẫu nhiên tụt từ `100.0%` (màn 1) xuống còn `15.4%` (màn 5).

### 4. Nếu có thêm 1 tuần, bạn làm gì trước tiên?
1. **Playtest thật với 5–10 người chơi mới** để đo thời gian suy nghĩ, tỷ lệ thua ở từng màn và tinh chỉnh độ khó màn 3–5 cho mượt đường cong cảm xúc.
2. **Xây Level Editor trực quan + Reverse Generator** ngay trong drawer (click đặt sọt/hướng/chute rồi bấm Solve & Export JSON) để sản xuất nhanh hàng chục màn.
3. **Bổ sung Undo (1–3 bước) và 1 booster Magnet** để tạo vòng lặp thử-sai thân thiện hơn khi màn dài hơn.
4. **Hoàn thiện Polish & Mobile UX:** hiệu ứng rung nhẹ (haptics trên mobile), đa dạng âm thanh theo chuỗi combo, và tối ưu load/render trên máy cấu hình thấp.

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
1. Tạo file `public/levels/level-06.json` theo cùng cấu trúc JSON (hỗ trợ 7 loại quả: `strawberry`, `banana`, `grapes`, `avocado`, `orange`, `peach`, `pineapple`).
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
