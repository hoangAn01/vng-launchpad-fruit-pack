# Nhật ký dùng AI

| Việc | Công cụ | AI làm gì | Bạn phải sửa gì |
|---|---|---|---|
| Chốt kiến trúc & luật core | Antigravity | Phân tích đề bài, so sánh thuật toán 3 game và đề xuất reskin *Car Match* thành *Fruit Pack Match* (tách logic đồng bộ khỏi animation 3D) | Chốt phạm vi prototype (chọn raycast thẳng, bỏ boosters để tập trung core loop + 5 màn + solver) |
| Kiểm tra & tải asset 3D | Antigravity | Kiểm tra danh mục Polyfork, tìm đúng URL tải `.glb`, tải về `public/models/` và verify header nhị phân `glTF` | Tự dựng thêm thùng carton gập nắp & nhãn dán quả bằng Three.js vì model Polyfork gộp 1 mesh không gập nắp được |
| Engine luật chơi & chống race condition | Antigravity | Viết `types.ts`, `logic.ts` (raycast 4 hướng, khay chờ 7 ô tự gom nhóm, match-3 đồng bộ, máng cấp hàng chute, validator) | Rà sửa lỗi TypeScript narrowing `result.status` và bổ sung kiểm tra 2 chute trùng ô spawn |
| Cảnh 3D Three.js & UI | Antigravity | Dựng `scene.ts`, `assets.ts`, `sound.ts`, `main.ts`, `style.css` (camera orthographic tự fit màn hình, animation đóng thùng 3 nhịp, drawer Solver/JSON) | Sửa lỗi thứ tự xoay Euler (`XYZ` → `rotateY` trên geometry / `YXZ`) khiến mũi tên nón 3D trên pallet và đường hover preview bị lệch góc; kiểm tra trực tiếp trên desktop & mobile |
| Solver & đo độ khó | Antigravity | Viết `solver.ts` dùng DFS + `BigInt` `removedMask` memoization, dominant-move pruning, branch-and-bound `minPeakTray` và 1.000 lượt Monte Carlo | Sửa lỗi TS strict trên biến `truncated`, sửa `buildGridFromMask` khi `chutes[0].queue` rỗng nhưng `chutes[1]` còn hàng (thêm regression test), và bổ sung `findSafeMoveFromState` cho nút gợi ý giữa ván |
| Thiết kế & cân bằng 5 màn chơi | Antigravity | Sinh 5 file JSON ban đầu và chạy `npm run solve` để kiểm tra nghiệm & tỷ lệ thắng | Lần 1 solver báo lỗi chia hết cho 3 ở màn 3–5 và deadlock ở màn 5 (chute bắn thẳng vào blocker/chute khác); tự tay đổi hướng/vị trí blocker-chute và tinh chỉnh queue màn 4–5 cho ra đường cong `100% → 100% → 40.3% → 20.6% → 15.4%` |
| Tài liệu & Deploy GitHub Pages | Antigravity | Tạo workflow GitHub Actions Pages, kiểm tra `npm test` / `npm run solve` / `npm run build` và test bản live | *(Điền thêm tên/mã dự thi và các chỉnh sửa thủ công sau khi bạn tự chơi thử bản Car Match gốc & playtest 5 màn)* |
| Chuyển luật về chuẩn Car Match (BFS) | Antigravity | Phát hiện bản mũi tên 4 hướng giống lai với *Maze Out!* sau khi kiểm tra lại luật gốc; bỏ mũi tên 1 hướng, chuyển engine & solver sang multi-source BFS tìm đường trống ra viền, thêm animation trượt 2 nhịp theo đường BFS và thiết kế lại 5 màn kiểu khoang xếp hàng (`100% → 100% → 43.1% → 34.4% → 7.6%`) | Giữ nguyên bản mũi tên cũ ở commit `c77778d` trong git log để có thể quay lại bất cứ lúc nào nếu cần |

---

> **Ghi chú trước khi nộp bài:** Hãy chơi thử lại cả 5 màn trên bản live (desktop & điện thoại), ghi thêm 1–2 dòng thực tế về những chi tiết bạn tự chỉnh sửa sau khi playtest vào bảng trên để nhật ký phản ánh đúng quá trình làm chủ bài làm của bạn.
