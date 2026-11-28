# Runbook: web + API trên Vercel, dữ liệu ở Neon, ảnh ở Cloudflare R2

Tất cả lệnh chạy trong thư mục `greentech-web/`. Không bao giờ commit file `.env*` hay file sao lưu.

API nằm ngay trong project Next.js (`app/api/...`, code ở `lib/server/`). Không còn server Go, Docker, Caddy hay Cloudflare Tunnel cho việc chạy thật.

## 0. Chạy thử và chạy test ở máy

1. Bật stack dev (Postgres có sẵn DB `greentech_test` + MinIO):
   ```
   docker compose -f ../greentech-api-go/docker-compose.dev.yaml up -d
   ```
2. Sao chép `env.test.example` thành `.env.test` (file này bị git bỏ qua, chỉ chứa giá trị của stack dev, không có bí mật thật).
3. Chạy `npm test` (chạy `node --test` với `.env.test`, từng file một vì các test dùng chung một DB). Kiểm tra kiểu: `npx tsc --noEmit`.

**Docker trong WSL (không dùng Docker Desktop):**
- Đặt `DOCKER_HOST=tcp://127.0.0.1:2375` (ví dụ `export DOCKER_HOST=tcp://127.0.0.1:2375`; trong PowerShell: `$env:DOCKER_HOST="tcp://127.0.0.1:2375"`). Nếu báo "connection refused", chờ khoảng 20 giây rồi thử lại.
- Cổng 2375 **không có xác thực**: chỉ bind vào `127.0.0.1`, không mở ra mạng.
- Engine chỉ chạy khi WSL còn sống: giữ một cửa sổ WSL mở (hoặc một tác vụ nền) và không để Windows ngủ hoặc tắt WSL.
- File init Postgres (`dev-init/create-test-db.sql`) được bind-mount vào container sẽ **lỗi** với daemon trong WSL (đường dẫn Windows không thấy được từ daemon), nên DB `greentech_test` không được tạo tự động. Tạo tay:
```
docker compose -f ../greentech-api-go/docker-compose.dev.yaml exec -T postgres psql -U greentech -c "CREATE DATABASE greentech_test"
```

## 1. Tạo Neon (qua Vercel Marketplace)

1. Vercel → project `greentech-web` → Storage / Marketplace → thêm **Neon**. Chọn region **Singapore** (`aws-ap-southeast-1`), cùng vùng với Vercel Functions (`sin1`, đã đặt trong `vercel.json`).
2. Marketplace tự thêm biến chuỗi kết nối vào project. Kiểm tra tên biến thực tế trong Settings → Environment Variables. API đọc `DATABASE_URL`: phải là chuỗi **pooled** (host có `-pooler`). Nếu Marketplace đặt tên khác, tự thêm `DATABASE_URL` với chuỗi pooled.
3. Đặt timeout truy vấn cho role (bộ pooler của Neon không nhận tham số khởi động, và migration tự gỡ timeout nên phải đặt **sau** lần `db-migrate` cuối của ngày chuyển, mục 5.2; có thể thử trước trên nhánh thử):
   ```
   ALTER ROLE <role> SET statement_timeout = '5s';
   ```
   Chạy bằng `psql` với chuỗi kết nối **không** pooled (hoặc trong SQL Editor của Neon). Có hiệu lực cho kết nối mới.
4. Neon Free: **tự ngủ sau khoảng 5 phút không dùng** (gói Free không tắt được) và thức lại trong khoảng 0,5 giây, nên request đầu sau khi ngủ chậm hơn một chút. Project không bị tạm dừng vì không hoạt động. Hạn mức (CU-giờ, dung lượng): kiểm tra lại trong bảng điều khiển Neon.
5. Preview dùng một **nhánh Neon thử** riêng (đừng cho Preview trỏ vào database production).
6. Nhắc lại ở mục 3: Preview cũng phải dùng **bucket R2 riêng** (xem mục 2.7).

## 2. Tạo bucket R2

1. Cloudflare → R2 → tạo bucket (ví dụ `greentech`).
2. **API token**: tạo token S3 chỉ cho **một bucket này** (quyền đọc/ghi object). Lưu Access Key ID, Secret và endpoint `https://<account-id>.r2.cloudflarestorage.com`.
3. **CORS** của bucket (trình duyệt upload thẳng bằng presigned URL): cho phép phương thức `PUT` (thêm header `Content-Type`) từ các origin:
   - `https://gtsol.vn`
   - `https://www.gtsol.vn`
   - URL preview của Vercel (ví dụ `https://greentech-web-*.vercel.app` hoặc đúng URL preview đang dùng; kiểm tra lại cách R2 nhận ký tự đại diện trong bảng điều khiển)
   - `http://localhost:3000`
4. R2 không hỗ trợ bucket policy. Ảnh được public qua **custom domain** của bucket (`img.gtsol.vn`, gắn vào ngày chuyển, mục 5) và qua URL **`r2.dev`** (bật trong Settings của bucket) chỉ dùng cho Preview.
5. Mọi object nằm dưới tiền tố key **`greentech/`** (`S3_KEY_PREFIX=greentech/`), để link cũ dạng `https://img.gtsol.vn/greentech/devices/...` vẫn chạy. URL công khai = `MEDIA_PUBLIC_URL` + `/` + `S3_KEY_PREFIX` + key. Production: `MEDIA_PUBLIC_URL=https://img.gtsol.vn`.
7. **Bucket riêng cho Preview (khuyến nghị mạnh).** Tạo thêm một bucket R2 thử (ví dụ `greentech-preview`) với token S3 riêng chỉ cho bucket đó, và đặt cho môi trường Preview. Nếu Preview dùng chung bucket production thì chạy `media-gc --delete` với biến Preview sẽ coi ảnh production là rác (DB nhánh thử không tham chiếu chúng) và **xóa ảnh production**. Biến khác nhau giữa Production và Preview: `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (token riêng), `S3_ENDPOINT` (nếu khác tài khoản), `MEDIA_PUBLIC_URL` (URL `r2.dev` của bucket thử), cùng `DATABASE_URL` và `JWT_SECRET` như bảng dưới.
8. `rclone` trước toàn bộ ảnh từ MinIO sang R2 với tiền tố `greentech/` (xem mục 5, bước chuẩn bị). **Chưa đụng tới `img.gtsol.vn`**: hiện nó là hostname của tunnel về MinIO ở máy nhà và web thật đang dùng.

## 3. Biến môi trường trên Vercel

Đặt ở Settings → Environment Variables, **tách Production và Preview**. Biến của server không bao giờ có tiền tố `NEXT_PUBLIC_`.

| Biến | Production | Preview | Local (dev) |
|---|---|---|---|
| `DATABASE_URL` | Neon production, chuỗi pooled | nhánh Neon thử, pooled | Postgres dev, ví dụ `postgres://greentech:greentech@127.0.0.1:5432/greentech?sslmode=disable` |
| `TEST_DATABASE_URL` | không đặt | không đặt | DB `greentech_test` (chỉ trong `.env.test`; tên DB phải kết thúc bằng `_test`) |
| `JWT_SECRET` | chuỗi ngẫu nhiên MỚI, >= 16 ký tự, không bắt đầu bằng `change-me` | một chuỗi khác, cũng ngẫu nhiên | tùy ý, >= 16 ký tự |
| `APP_ENV` | `production` (bật các luật kiểm tra cấu hình chặt) | không đặt | không đặt |
| `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` | endpoint của tài khoản chứa bucket thử | `http://127.0.0.1:9000` |
| `S3_REGION` | `auto` | `auto` | `us-east-1` |
| `S3_ACCESS_KEY_ID` | token R2 | token R2 của bucket thử | `minioadmin` |
| `S3_SECRET_ACCESS_KEY` | token R2 (>= 10 ký tự) | token R2 của bucket thử | `minioadmin` |
| `S3_BUCKET` | tên bucket R2 | **bucket thử riêng** (mục 2.7) | `greentech` |
| `S3_KEY_PREFIX` | `greentech/` | `greentech/` | để trống |
| `MEDIA_PUBLIC_URL` | `https://img.gtsol.vn` | URL `r2.dev` của bucket thử | `http://localhost:9000/greentech` |
| `TRANSLATE_PROVIDER` | `googlefree` (mặc định) hoặc `none` | `googlefree` hoặc `none` | `none` |
| `NEXT_PUBLIC_API_URL` | **`/api` hoặc xóa biến** (mặc định đã là `/api`) | `/api` hoặc xóa | để trống/`/api` |
| `API_INTERNAL_URL` | **xóa** | **xóa** | không dùng |

`ADMIN_EMAIL` và `ADMIN_PASSWORD` chỉ được `scripts/seed-admin.mjs` đọc; đặt trong shell khi chạy, không cần đặt trên Vercel.

Ghi chú:
- **(R7)** Trước đây `NEXT_PUBLIC_API_URL` trỏ `https://api.gtsol.vn/api` và có `API_INTERNAL_URL`. Giờ API cùng origin với web: đặt `NEXT_PUBLIC_API_URL=/api` (hoặc xóa) và **xóa `API_INTERNAL_URL`**. Ghi lại giá trị cũ trước khi đổi để quay lui (mục 6).
- Ở production, request đầu tiên kiểm tra cấu hình: `JWT_SECRET` >= 16 ký tự và không phải `change-me...`, `S3_ACCESS_KEY_ID` có giá trị, `S3_SECRET_ACCESS_KEY` >= 10 ký tự, `S3_ENDPOINT` và `S3_BUCKET` được đặt rõ ràng, `S3_KEY_PREFIX` để trống hoặc kết thúc bằng `/`, `MEDIA_PUBLIC_URL` là URL http(s) tuyệt đối. Sai thì trả 500 và ghi log rõ.
- **Hobby là gói phi thương mại** theo điều khoản của Vercel. Web công ty đã chạy trên Hobby từ trước, nhưng thiết kế này làm tăng mức phụ thuộc vào Vercel. Chủ shop đã được báo; xem lại điều khoản và hạn mức (thời gian chạy mỗi function, body request khoảng 4,5 MB) trong bảng điều khiển Vercel.
- **Biến đánh dấu Sensitive** trên Vercel sẽ được `vercel env pull` kéo về **rỗng**. Trước khi chạy `db-migrate` hay `media-gc` với file vừa kéo về, kiểm tra `DATABASE_URL` (và `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) trong file **không rỗng**; nếu rỗng thì đặt tay trong shell hoặc bỏ đánh dấu Sensitive.
- Excel nhập biến tần tối đa **4 MB** (để không đụng giới hạn body của Vercel). Ảnh thì trình duyệt upload thẳng lên R2, tối đa 5 MB mỗi ảnh.

## 4. Migration và tạo admin

Chạy tay từ máy của bạn (không chạy khi function khởi động).

**Quy tắc quan trọng: trước ngày chuyển, KHÔNG BAO GIỜ chạy `db-migrate` hay `seed-admin` lên database Neon PRODUCTION.** Database production phải còn **trống** cho tới lúc khôi phục bản dump ở ngày chuyển (mục 5). Mọi việc thử (deploy preview, khôi phục thử) dùng một **nhánh Neon thử** hoặc một database tạm riêng, với chuỗi kết nối của nhánh đó:
```
DATABASE_URL="<chuỗi nhánh Neon thử, không pooled>" node scripts/db-migrate.mjs
DATABASE_URL="<chuỗi nhánh Neon thử, không pooled>" ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/seed-admin.mjs
```
Hai lệnh trên có lối tắt npm: `npm run db:migrate` và `npm run db:seed-admin` (cùng biến môi trường).
- `db-migrate` không có bảng ghi nhớ phiên bản: nó chạy lại **toàn bộ** các file SQL `0001`–`0005` (viết sao cho chạy lại được), có advisory lock như bản Go. Vì vậy nó phải chạy **sau** khi khôi phục dump, không phải trước. Với bản có migration mới sau này, chạy nó **trước khi deploy** bản đó.
- Khi database production đã có dữ liệu (sau ngày chuyển), lấy biến production về rồi chạy:
  ```
  vercel env pull .env.production.local --environment=production
  node --env-file=.env.production.local scripts/db-migrate.mjs      # hoặc: node --env-file=.env.production.local --run db:migrate
  ```
  (kiểm tra `DATABASE_URL` trong file không rỗng, xem ghi chú Sensitive ở mục 3; file `.env.production.local` bị git bỏ qua; xóa sau khi xong.) Phải thấy dòng `migrations applied`.
- **(R8)** `seed-admin` **tạo hoặc cập nhật** admin theo `ADMIN_EMAIL`/`ADMIN_PASSWORD`: chạy lại sẽ **đặt lại mật khẩu admin** về `ADMIN_PASSWORD`. Dùng cả để đổi mật khẩu. Production đã có tài khoản admin từ bản dump, nên không cần chạy `seed-admin` ở ngày chuyển; chỉ chạy khi muốn đặt lại mật khẩu.
- Đăng nhập sai nhiều lần bị khóa tạm theo email và IP (bảng `login_attempts`, migration 0005). Ngưỡng và thời gian khóa xem `lib/server/loginLimit.ts`. Khi bị khóa, API trả `TOO_MANY_ATTEMPTS` (429).
- **Điều cần biết:** ai biết email admin có thể khóa admin 15 phút bằng cách gửi 5 mật khẩu sai (đánh đổi đã chấp nhận trong thiết kế). Chờ 15 phút, hoặc xóa các dòng ghi nhận bằng SQL (Neon SQL Editor hoặc `psql`):
  ```sql
  DELETE FROM login_attempts WHERE email = lower('<email admin>');
  -- hoặc xóa hết:  DELETE FROM login_attempts;
  ```
- Seed sản phẩm mẫu (`scripts/seed-products.mjs`) chỉ dùng khi dev.

## 5. Ngày chuyển (đúng thứ tự)

**Chuẩn bị (trước ngày chuyển)**
1. Tạo Neon và bucket R2 (mục 1, 2). **Chưa đụng tới `img.gtsol.vn`.**
2. `rclone` trước toàn bộ ảnh MinIO `greentech` sang R2 dưới tiền tố `greentech/` (cấu hình hai remote: `minio` loại S3 trỏ máy nhà, `r2` loại S3 trỏ R2):
   ```
   rclone sync minio:greentech r2:<bucket>/greentech --progress
   ```
   Preview dùng URL `r2.dev` (hoặc subdomain thử) làm `MEDIA_PUBLIC_URL`.
3. Deploy bản web mới lên **preview** Vercel, trỏ một **nhánh Neon thử** (không phải production), và **diễn tập đúng thứ tự của ngày chuyển** trên nhánh đó: nhánh trống → khôi phục bản dump → so số dòng → `db-migrate`. Cụ thể:
   ```
   psql -v ON_ERROR_STOP=1 --single-transaction "<chuỗi nhánh thử, không pooled>" -f move.sql
   DATABASE_URL="<chuỗi nhánh thử, không pooled>" node scripts/db-migrate.mjs     # phải in: migrations applied
   ```
   Kiểm tra: số dòng từng bảng bằng với máy nhà; `SELECT count(*) FROM login_attempts;` chạy được (trả 0, chứng tỏ migration 0005 đã thêm bảng); `curl -s <URL preview>/api/devices` (như khách) trả danh sách thiết bị; rồi kiểm tra hết chức năng. Chưa diễn tập thành công thì không sang ngày chuyển. Xóa nhánh thử sau khi xong, hoặc làm lại từ nhánh trống nếu cần diễn tập lần nữa.

**Ngày chuyển**
1. **Tạm dừng sửa admin** (chủ shop xác nhận giờ).
2. Database Neon production lúc này còn **trống** (chưa từng chạy `db-migrate`/`seed-admin`). `pg_dump` từ máy nhà (cả cấu trúc lẫn dữ liệu), khôi phục vào Neon production bằng `psql`, so số dòng từng bảng, **rồi mới** chạy `db-migrate`:
   ```
   docker compose -f ../greentech-api-go/docker-compose.yaml exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" --no-owner --no-privileges -f /tmp/move.sql "$POSTGRES_DB"'
   docker compose -f ../greentech-api-go/docker-compose.yaml cp postgres:/tmp/move.sql ./move.sql
   docker compose -f ../greentech-api-go/docker-compose.yaml exec -T postgres rm /tmp/move.sql
   psql -v ON_ERROR_STOP=1 --single-transaction "<chuỗi Neon production, không pooled>" -f move.sql
   ```
   Lệnh chạy từ `greentech-web/`; `-f ../greentech-api-go/docker-compose.yaml` trỏ tới compose của repo Go (compose cũng đọc `.env` nằm cạnh file đó để có `POSTGRES_USER`/`POSTGRES_DB`). `move.sql` nằm ở **thư mục hiện tại, tức `greentech-web/move.sql`** (chứa dữ liệu thật: không commit, xóa sau khi xong; cũng dùng chính file này cho buổi diễn tập ở mục 5 chuẩn bị). `--single-transaction` cùng `ON_ERROR_STOP=1` làm khôi phục dừng và hoàn tác toàn bộ ở lỗi đầu tiên, không để một bản khôi phục dở dang chạy tiếp trong im lặng. Ghi file **trong container** rồi `cp` ra (không dùng `>` của PowerShell, làm hỏng mã hóa file). Bản dump đã chứa bảng, trigger, hàm và các lệnh `CREATE EXTENSION` (`pgcrypto`, `unaccent`, `pg_trgm`); nếu `psql` báo thiếu quyền tạo extension, tạo ba extension này trong SQL Editor của Neon rồi khôi phục lại từ database trống.
   Đối chiếu số dòng từng bảng ở máy nhà và ở Neon (chạy cùng một câu `SELECT count(*) FROM <bảng>` cho từng bảng, kể cả `users`, `products`, `devices`, `device_categories`, `brands`). Chỉ khi khớp mới tiếp tục:
   ```
   DATABASE_URL="<chuỗi Neon production, không pooled>" node scripts/db-migrate.mjs
   ```
   Script chạy lại được: nó thêm bảng `login_attempts` của migration 0005 và áp lại `0001`–`0004` mà không hại gì. Chủ shop phải thấy dòng **`migrations applied`**. Kiểm tra `SELECT count(*) FROM login_attempts;` trả 0. Cuối cùng đặt `statement_timeout` cho role (mục 1.3).
3. `rclone` đồng bộ **lần cuối** bucket MinIO `greentech` sang R2 dưới tiền tố `greentech/`. Đối chiếu số object (`rclone size` hoặc `rclone check` ở hai bên).
4. **Xóa hostname `img.gtsol.vn` khỏi tunnel**, rồi gắn `img.gtsol.vn` làm **custom domain của bucket R2**. Ảnh gián đoạn vài phút.
5. **SQL đổi host ảnh.** Trước hết đếm các tiền tố đang có (không ghi gì):
   ```sql
   SELECT left(u, position('/greentech/' in u) + 10) AS prefix, count(*)
   FROM (
     SELECT img_src AS u FROM devices
     UNION ALL SELECT img_src FROM products
     UNION ALL SELECT unnest(gallery) FROM products
   ) t
   WHERE u <> ''
   GROUP BY 1 ORDER BY 2 DESC;
   ```
   Ghi lại kết quả. Rồi đổi host (trong một transaction):
   ```sql
   BEGIN;
   UPDATE devices
      SET img_src = replace(img_src, 'https://api.gtsol.vn/greentech/', 'https://img.gtsol.vn/greentech/')
    WHERE img_src LIKE 'https://api.gtsol.vn/greentech/%';
   UPDATE products
      SET img_src = replace(img_src, 'https://api.gtsol.vn/greentech/', 'https://img.gtsol.vn/greentech/')
    WHERE img_src LIKE 'https://api.gtsol.vn/greentech/%';
   UPDATE products
      SET gallery = ARRAY(
            SELECT replace(g, 'https://api.gtsol.vn/greentech/', 'https://img.gtsol.vn/greentech/')
            FROM unnest(gallery) WITH ORDINALITY AS t(g, i) ORDER BY i)
    WHERE EXISTS (SELECT 1 FROM unnest(gallery) g WHERE g LIKE 'https://api.gtsol.vn/greentech/%');
   COMMIT;
   ```
   Chạy lại câu `SELECT` đếm: không còn tiền tố `https://api.gtsol.vn/greentech/`. Nếu còn host khác (ví dụ `http://localhost:9000/...`), xử lý riêng; `media-gc` khớp theo key nên không coi ảnh còn dùng là rác.
6. Deploy **production** với `MEDIA_PUBLIC_URL=https://img.gtsol.vn` (và các biến ở mục 3, gồm `NEXT_PUBLIC_API_URL=/api`, xóa `API_INTERNAL_URL`).
7. Kiểm tra trên `gtsol.vn`: xem danh sách, lọc, tìm kiếm không dấu, đăng nhập, thêm/sửa/xóa thiết bị có ảnh, nhập Excel, thùng rác. Kiểm tra cache:
   ```
   curl -sI https://gtsol.vn/api/devices | grep -i x-vercel-cache      # lần 1: MISS (hoặc STALE)
   curl -sI https://gtsol.vn/api/devices | grep -i x-vercel-cache      # lần 2: HIT
   curl -sI "https://gtsol.vn/api/devices?admin=1" | grep -i -E "x-vercel-cache|cache-control"
   ```
   Yêu cầu: gọi `GET /api/devices` như khách hai lần thì lần hai là `x-vercel-cache: HIT`; `?admin=1` **không bao giờ** được cache (`Cache-Control: private, no-store`, không có `HIT`), và khách không thấy `costPrice`. Khách thấy thay đổi của admin chậm tối đa khoảng 1 phút.
8. **Đặt redirect cho `api.gtsol.vn`** (Cloudflare, bật mây cam cho `api.gtsol.vn`; Redirect Rules có trong gói Free). Hai rule theo thứ tự:
   1. Path bắt đầu bằng `/greentech/` → chuyển 301 sang `https://img.gtsol.vn/greentech/*` (giữ nguyên phần đường dẫn sau host; kiểm tra lại cách viết biểu thức động trong bảng điều khiển).
   2. Mọi đường khác → chuyển 301 sang `https://gtsol.vn`.
9. **Tắt stack máy nhà, giữ volume ít nhất 2 tuần.** Mã Go giữ trong repo tới 2 tuần sau khi chuyển xong, rồi xóa bằng một thay đổi riêng. `attach-images` không được viết lại: nếu còn cần, chạy nốt trên stack máy nhà **trước** ngày chuyển.

## 6. Quay lui

1. Deploy lại bản web cũ trên Vercel (**Instant Rollback**), đặt lại `NEXT_PUBLIC_API_URL` (và `API_INTERNAL_URL`) về giá trị cũ đã ghi.
2. Bỏ hai redirect rule của `api.gtsol.vn`.
3. Trả `img.gtsol.vn` về tunnel (gỡ custom domain khỏi bucket R2, thêm lại Public Hostname trong Cloudflare Tunnel).
4. Bật lại stack máy nhà (`docker compose up -d`).
5. `rclone` ảnh mới từ R2 về MinIO, **bỏ tiền tố `greentech/`**:
   ```
   rclone copy r2:<bucket>/greentech minio:greentech --progress
   ```
   **Dữ liệu sửa sau khi chuyển (database) sẽ không có ở máy nhà**: bản dump chỉ chứa dữ liệu tại thời điểm chuyển. Nếu cần giữ, `pg_dump` từ Neon và khôi phục lại vào Postgres máy nhà trước khi bật API cũ. URL ảnh trong DB nhà cũng phải đổi lại host nếu đã đổi (câu SQL ngược lại với mục 5.5).

## 7. Sao lưu (làm tay, định kỳ)

```
pg_dump "<chuỗi Neon không pooled>" -f backup-pg-YYYYMMDD.sql
rclone sync r2:<bucket>/greentech ./backup-r2 --progress
```
- Không dùng chuyển hướng `>` của PowerShell 5.1 cho `pg_dump` (ghi sai mã hóa); dùng `-f`.
- Lưu bản sao ra ổ ngoài hoặc đám mây khác. Không commit.
- Neon Free có khôi phục theo thời điểm trong thời gian ngắn. Khoảng thời gian cụ thể: kiểm tra lại trong bảng điều khiển Neon (mục Restore / History), đừng coi đó là bản sao lưu duy nhất.

## 8. Dọn ảnh rác (`media-gc`)

Tìm ảnh trong `devices/` và `products/` mà không thiết bị/sản phẩm (kể cả thiết bị trong thùng rác và gallery) nào còn dùng. Chỉ đụng tới hai thư mục này; ảnh mới hơn `--min-age` (mặc định `1h`, dạng Go như `30m`, `1h30m`) được bỏ qua để upload đang dở không bị xóa.

Script đọc biến từ môi trường của tiến trình (`DATABASE_URL`, `JWT_SECRET`, `S3_*`, `MEDIA_PUBLIC_URL`), nên chủ shop chạy với biến production, ví dụ sau `vercel env pull`:
```
vercel env pull .env.production.local --environment=production
node --env-file=.env.production.local scripts/media-gc.mjs                # chỉ liệt kê (an toàn)
node --env-file=.env.production.local scripts/media-gc.mjs --min-age 30m  # đổi tuổi tối thiểu
node --env-file=.env.production.local scripts/media-gc.mjs --delete       # xóa thật, chạy sau khi đã xem danh sách
```
- Mặc định chỉ in dòng `ORPHAN <key> <thời điểm>` và tổng `orphans=N deleted=M`.
- Nếu truy vấn các URL đang dùng báo lỗi, script dừng và **không xóa gì**, kể cả khi có `--delete`.
- Với stack dev: `DATABASE_URL=<chuỗi dev> node --env-file=.env.test scripts/media-gc.mjs`.
