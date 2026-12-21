# ส่งต่องานให้ Claude — ใครๆก็ทำ Motion ได้

อัปเดต 21 ธันวาคม 2026 · ชื่อแพ็กเกจ `motionkit` รุ่น 0.1.0 · เอกสารนี้อ่านได้โดยไม่ต้องมีประวัติแชต

## อ่านก่อนเริ่ม

เจ้าของโปรเจกต์ต้องการให้ผู้ใช้ทั่วไปทำโฆษณา Out of Home (OOH) ได้ง่าย เลือกไฟล์ เลือกจอ เลือกเวลา แล้วได้งานที่นำไปแก้ได้ละเอียดแบบโปรแกรมตัดต่อ พร้อมจำลองภาพบนป้าย Plan B Media ให้ลูกค้าดู สื่อสารกับเจ้าของงานเป็นภาษาไทย ใช้ชื่อเมนูภาษาอังกฤษตามที่เห็นในแอป

**AI Artwork Decomposition รอบแรกสร้างแล้ว (18 ธ.ค. 2026)** รับ Key Visual ภาพเดียว แยกสินค้า โลโก้ ข้อความ CTA และ Clean Plate ด้วยตัววิเคราะห์ในเครื่อง (Computer Vision แบบกฎ ไม่ใช่โมเดล AI ที่ฝึกมา) มีหน้า AI Layer Review และ Motion แบบคง Layout เดิม ดูรายละเอียดในหัวข้อ "งานถัดไป" ยังไม่ได้เลือกผู้ให้บริการ AI อนุมัติงบ หรืออนุญาตให้อัปโหลดไฟล์ลูกค้าไปภายนอก เจ้าของงานต้องการเผยแพร่เป็น Web App บน GitHub (ยังไม่มี .git/remote ต้องถามชื่อ repository ก่อน push)

**รอบ 21 ธ.ค. 2026 (ตามแผน "After Effects ที่ใช้ง่ายที่สุด" ข้อ 1–3)** เพิ่ม Keyframe/Easing/Mask/Blend แบบ AE, AE kit ที่สร้างคีย์จริงและบันทึก .aep ผ่าน ExtendScript + ปลั๊กอิน CEP ใน ae-extension/ (ยังไม่ได้ทดสอบใน After Effects จริง), Import ลึกขึ้น (PSD mask/clipping/blend/style/ข้อความ, AI แยกเลเยอร์จาก Acrobat Layers, แยกช็อตวิดีโอ) และ Motion Library 36 ท่าที่ Smart Auto Motion ใช้เลือกท่าเข้า ข้อ 4 เจ้าของงานเลือกให้ "ทำในเครื่องไปก่อน" (21 ธ.ค. 2026): สร้าง Motion Director แบบกฎใน src/director.ts พร้อมปุ่ม AI Director ใน Editor (ปุ่มใน Editor รวมกับ Smart Auto Motion แล้วตามที่เจ้าของงานเลือกชื่อนี้ 21 ธ.ค. 2026 มีสองโหมด สร้างจากไฟล์/จัด Motion งานนี้ใหม่) ยังไม่มี backend หรือโมเดลภายนอก ถ้าจะเสียบโมเดลภายหลังให้ implement type Director (รับ Brief ซึ่งไม่มีพิกเซลหรือชื่อไฟล์ คืน Plan) แล้วยังต้องขออนุมัติก่อนส่งข้อมูลออก

**Repository** https://github.com/piyanon11/motionkit (Public) และ GitHub Pages https://piyanon11.github.io/motionkit/ deploy อัตโนมัติเมื่อ push main เครื่องนี้ push ไม่ได้ (ไม่มี credential และ git shim ติด Xcode license ใช้ /Library/Developer/CommandLineTools/usr/bin/git แทน) ที่ผ่านมาอัปโหลดผ่านหน้าเว็บ GitHub ใน Chrome ของผู้ใช้ ห้ามกรอก token/รหัสผ่านแทนผู้ใช้

**ปัญหาที่ต้องแก้ให้ตรงจุด** คือผู้ใช้เคยประเมินผล Smart Auto Motion รุ่นแรกว่าธรรมดาจนใช้จริงไม่ได้ เพราะทุกช็อตคล้ายกัน รุ่นล่าสุดเพิ่ม 3 สไตล์และพรีวิวแล้ว แต่ยังไม่ได้รับการยืนยันจากผู้ใช้ว่าคุณภาพผ่านเกณฑ์ ควรเทียบวิดีโอจาก Artwork เดียวกันก่อนและหลังปรับ โดยดูทั้งภาพเต็มและภาพจำลองบนป้ายจริง

## เปิดและตรวจระบบ

ทำงานจากโฟลเดอร์ที่มี `package.json` ใช้ Node.js 24 และ npm ทดสอบด้วย Chrome บนเดสก์ท็อปผ่าน localhost หรือ HTTPS เพื่อให้ใช้ WebCodecs ได้

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

เปิด URL ที่ Vite แสดง ปกติคือ http://127.0.0.1:5173/ บน Mac มีไฟล์ [เปิด ใครๆก็ทำ Motion ได้.command](<เปิด ใครๆก็ทำ Motion ได้.command>) ให้ดับเบิลคลิกด้วย

```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1
```

- ตรวจล่าสุดด้วย Node 24 ผ่าน 106/106 tests (21 ธ.ค. 2026) และ production build ผ่าน ยังมีคำเตือนเรื่องขนาด bundle และ directive ของ dependency
- [README.md](README.md) อธิบายการใช้งาน ส่วน [tests/](tests/) ใช้ Node test runner ทดสอบการคำนวณ ยังไม่มีชุดทดสอบเบราว์เซอร์ใน repository
- [vite.config.ts](vite.config.ts) ใช้ relative base สำหรับ static hosting และ [.github/workflows/pages.yml](.github/workflows/pages.yml) มี workflow แบบสั่งรันเองสำหรับ GitHub Pages ยังไม่ยืนยันว่ามีเว็บออนไลน์ที่เผยแพร่แล้ว โฟลเดอร์ที่ตรวจไม่มี `.git` ห้ามสมมติว่ามี remote หรือประวัติสำหรับย้อนคืน
- แอปเก็บงานล่าสุดเพียงหนึ่งโปรเจกต์ต่อ origin ใน IndexedDB ใช้โปรไฟล์เบราว์เซอร์แยกสำหรับ QA เพราะการสร้างงานใหม่และ Open sample จะแทนงานที่บันทึกไว้ Undo ใช้ได้เฉพาะเซสชันนั้น

## สิ่งที่ทำงานแล้วและขอบเขต

| ส่วน | พฤติกรรมปัจจุบัน |
| --- | --- |
| Import | PNG, JPG/JPEG, WebP, AVIF, PSD (mask, clipping, blend, style หลัก, ข้อความแปลงเป็นข้อความแก้ได้), AI/PDF หน้าแรก แยกเลเยอร์เมื่อมี Acrobat Layers, วิดีโอแยกช็อตได้ ยังไม่รองรับ PSB |
| วิดีโอและเพลง | MP4, MOV, M4V, WebM ตาม codec ที่เบราว์เซอร์อ่านได้ ใช้ภาพจากวิดีโอและเพลง MP3/WAV หนึ่งแทร็ก ไม่ผสมเสียงต้นฉบับของคลิป |
| Editor | แก้ Transform, In/Loop/Out, ข้อความไทยและอังกฤษ, Text Motion และ Layer Styles ได้ ข้อความที่ฝังในภาพหรือ PSD ยังเป็นพิกเซล |
| Timeline | Scene ใช้แก้ Layer ส่วน Master ใช้เรียงและยืดฉาก ปรับ Transition เลื่อนหัวอ่านข้ามฉาก จัดจังหวะด้วย Waveform ปรับตำแหน่งและระดับเสียง |
| Smart Auto Motion | เลือก 6/10/15/30 วินาที จอแนวนอน แนวตั้ง จัตุรัส จอกว้าง หรือกำหนดพิกเซลคู่ 64–4096 ต่อด้าน รวมสูงสุด 8,294,400 พิกเซล ความสามารถของ encoder ขึ้นกับเครื่อง |
| งานสร้างอัตโนมัติ | เลือก Impact, Silk, Neon กรอกพาดหัวกับข้อความช็อตรายละเอียดได้ กำหนดบทบาทไฟล์เองได้ กดดูตัวอย่าง สลับสไตล์ แล้วจึงกดใช้แบบนี้ มี Safe Area 5% และตัวเลือกวนภาพ |
| Export | MP4 H.264 30 fps พร้อม AAC เมื่อเปิดเพลง, GIF ไม่มีเสียง และ AE kit แบบทดลอง ไฟล์ ZIP มี Assets, Project.json และ Create Project.jsx ให้รันใน After Effects แล้ว Save As เป็น .aep ยังไม่มีตัวเขียน .aep โดยตรง |
| Auto Mock up | เลือกภาพสถานที่ ปรับมุมจอ บันทึกภาพและสเปกเอง ส่งออก MP4 พร้อมสถานที่และเพลงได้ ด้านยาว 1920 หรือ 1280 px ปุ่ม Export หลักยังส่งออกเฉพาะงานโฆษณา |

AE kit ส่งวิดีโอ เพลง Keyframe/Easing, Mask, Blend และการเปลี่ยนฉากเป็นของจริงใน AE แล้ว ข้อความยังเป็นภาพ (มีเลเยอร์ข้อความแก้ได้ซ่อนไว้) Text Motion แยกตัวอักษรเหลือเฟรมสุดท้าย ยังไม่ได้รันใน After Effects จริง และยังเปิด Project.json กลับเข้าเว็บไม่ได้

**Plan B Media Library** มี  Bravo BKK, Parc Paragon, The District Em, Exchange Tower, Twin Tube+ และ SO Bangkok ขนาดที่มากับแอปเป็นค่าร่างสำหรับจำลอง ต้องตรวจใบสเปกก่อนผลิตไฟล์ส่งขึ้นจอจริง ภาพสถานที่อ้างอิงจาก [รายการแหล่งภาพ](public/boards/SOURCES.md) ควรตรวจสิทธิ์ก่อนเผยแพร่ ป้ายหลายหน้าฉายงานเดียวกันแต่ละหน้า ยังไม่รองรับงานต่อเนื่องข้ามมุมหรือวัตถุบังด้านหน้า

## แผนที่โค้ด

ใช้ React 19 + TypeScript + Vite + Canvas 2D ประมวลผลในเบราว์เซอร์ ปัจจุบันไม่มี API server หรือฐานข้อมูลบนคลาวด์

| ไฟล์ | จุดที่ควรอ่าน |
| --- | --- |
| [src/main.tsx](src/main.tsx) | Editor, choose, bring, usePreview, commit, Undo/Redo, เล่นและบันทึกงาน |
| [src/ooh.tsx](src/ooh.tsx) | Setup สำหรับ Smart Auto Motion, ขั้นดูตัวอย่างและยืนยัน, Mock และคลังสื่อ |
| [src/auto.ts](src/auto.ts) | Smart, Role, analyze, prepare และ compose เป็นจุดเชื่อมหลักของระบบแยกเลเยอร์ |
| [src/vision.ts](src/vision.ts) | TensorFlow.js ใช้ MobileNet ใน public/ จำแนกวัตถุระดับภาพ ไม่มีตำแหน่งวัตถุหรือ Mask |
| [src/direction.ts](src/direction.ts) | วิเคราะห์โทนสีและสร้างกราฟิก แสง เงา เป็น Layer แยก |
| [src/model.ts](src/model.ts) และ [src/story.ts](src/story.ts) | Project, Layer, sample, Film, Caption, schedule, total, locate, alignJoin และ migration |
| [src/assets.ts](src/assets.ts) และ [src/paint.ts](src/paint.ts) | importArt, asset, drawFilm, hit testing, การวาดข้อความและ Style |
| [src/workspace.tsx](src/workspace.tsx), [src/controls.tsx](src/controls.tsx), [src/layerTools.tsx](src/layerTools.tsx) | Canvas, Scene Timeline, รายการ Layer และ Inspector |
| [src/master.tsx](src/master.tsx), [src/scenes.tsx](src/scenes.tsx), [src/music.tsx](src/music.tsx) | Master Timeline, Player, Transition และ Waveform |
| [src/rhythm.ts](src/rhythm.ts), [src/media.ts](src/media.ts) | หาจุดที่พลังเสียงเพิ่มขึ้น เลือกจังหวะตัดฉาก ถอดรหัสวิดีโอ และซิงก์เสียง |
| [src/boards.ts](src/boards.ts) | พิกัดสี่มุมและ projector ที่ใช้ร่วมกันระหว่างพรีวิวกับไฟล์ Mock up |
| [src/dialogs.tsx](src/dialogs.tsx), [src/render.ts](src/render.ts) | Export UI, Mediabunny/WebCodecs, GIF, JSX และ ZIP |
| [src/storage.ts](src/storage.ts) | IndexedDB ฐาน motionkit-v1, store studio, งาน current และรายการ board/ แยกกัน |
| [src/decomposition.ts](src/decomposition.ts) | แกนแยกเลเยอร์แบบ pure (ไม่มี DOM): background, groupParts, pushPull, punchText, extract, fullPlate, place และสัญญา Analyzer |
| [src/decompose.worker.ts](src/decompose.worker.ts), [src/split.ts](src/split.ts) | Worker วิเคราะห์/ตัดภาพเต็มความละเอียด, Approved, prepareSplit (keep/smart), layersFromSplit |
| [src/LayerReview.tsx](src/LayerReview.tsx) | หน้า AI Layer Review: มุมมอง 4 แบบ แปรง Mask รวมชิ้น ล็อก ลองขยับ |
| [src/keys.ts](src/keys.ts), [src/keyTools.tsx](src/keyTools.tsx) | Keyframe ต่อ property (t นับจากต้นเลเยอร์, ease = cubic-bezier ขาออกหรือ hold), fit ใช้แปลง preset เป็นคีย์ (bake ใน model.ts), aeEase แปลงเป็น speed/influence ของ AE; UI คีย์ กราฟ Easing, Mask, Blend, ปุ่มแก้ข้อความ PSD |
| [src/aescript.ts](src/aescript.ts), [src/aekit.ts](src/aekit.ts), [ae-extension/](ae-extension/) | ตัวสร้าง ExtendScript (pure, ทดสอบใน Node ได้), ตัวรวม ZIP ของ AE kit, ปลั๊กอิน CEP MotionKit |
| [src/psd.ts](src/psd.ts), [src/shots.ts](src/shots.ts) | นำเข้า PSD (mask, clipping, blend, style, origin ของข้อความ) และหาจุดตัดช็อตวิดีโอ (detectShots อยู่ใน media.ts) |
| [src/library.ts](src/library.ts), [src/motionPicker.tsx](src/motionPicker.tsx) | Motion Library 36 ท่า เป็นค่า Motion.kind ได้โดยตรง (sample ใน model.ts เรียก moveAt/shift), applyMove สำหรับเขียนเป็นคีย์, chooser และ direct ที่ compose เรียกหลังสร้างฉาก; MotionPicker คือกริด In/Loop/Out พร้อมพรีวิวเล่นวน |
| [src/director.ts](src/director.ts) | Motion Director (ข้อ 4 แบบในเครื่อง): Brief (บทบาท ขนาด เวลา จำนวนตัวอักษร จังหวะเพลง ไม่มีพิกเซล) → Plan (Cue In/Loop/Out ต่อเลเยอร์) ผ่านสัญญา Director, planLocal ใช้กฎ ลำดับเข้า เวลาอ่าน snap จังหวะ กลุ่มขยับด้วยกัน, guessRole เดาบทบาทจากชื่อ/ข้อความ/ขนาด, applyPlan ยอมรับเฉพาะชื่อท่าที่มีจริง ใช้ทั้งใน compose (staged) และปุ่ม AI Director ใน Editor |
| [src/clipOps.ts](src/clipOps.ts), [src/clipLane.tsx](src/clipLane.tsx), [src/motionTab.tsx](src/motionTab.tsx) | ก้อน Motion: place/edit/nudge/copy/rows (pure), ก้อนบนแถบเลเยอร์ใน Scene Timeline (ลากย้าย ยืด ปุ่มความแรง Alt-ลากทำซ้ำ รับการ์ดที่ลากมาวาง), แท็บ Motion ใน Inspector |
| [src/transformBox.tsx](src/transformBox.tsx), [src/groups.ts](src/groups.ts) | กรอบ Transform บน Canvas (มุม = scale, กลางขอบ = skew, ปุ่ม = rotation, แกนหมุน = anchor โดยชดเชย x/y ให้ภาพไม่ขยับ) และกลุ่มเลเยอร์แบบ pure (group/ungroup/moveTo/moveInto/runs) |
| [src/choreo.ts](src/choreo.ts) | Motion แบบคง Layout: reveal → detail → lockup, plan ตัดตามจังหวะเพลง, กติกาชิ้นที่ล็อก |

### ข้อตกลงข้อมูลที่ต้องรักษา

- Film v2 เก็บ scenes, index, music, boardId และ loopBack แต่ละฉากเป็น Project v1 ลำดับ Layer ในอาร์เรย์เรียงจากหน้าสุดไปหลังสุด วาดย้อนลำดับ
- Layer.id ระบุเลเยอร์แต่ละตัว ส่วน Layer.asset อ้างถึงข้อมูลภาพที่ใช้ซ้ำได้ใน Assets เมื่อสร้างสำเนาข้ามฉาก ต้องสร้าง id ใหม่ แต่ใช้ asset เดิมได้
- พิกัด x/y คือจุดกึ่งกลางเลเยอร์ หน่วยพิกเซลจากซ้ายบนของงาน scale และ opacity ใช้เปอร์เซ็นต์ rotation ใช้องศา เวลาใช้วินาที ช่วงเริ่มและสิ้นสุดของ Layer เป็นเวลาในฉาก
- Transition อยู่กับฉากที่เข้ามา ช่วงเวลาซ้อนทำให้เวลารวมสั้นลง ใช้ schedule และ total ใน story.ts เป็นหลัก อย่าบวก duration ตรง ๆ
- รูปภาพเก็บเป็น Canvas ตอนใช้งานและ Blob ตอนบันทึก ฟังก์ชัน save เก็บเฉพาะ asset ที่งานอ้างถึง main.tsx ยังล้าง asset ที่หลุดจากงานและประวัติ หากเพิ่มต้นฉบับหรือ Mask ที่ต้องเปิดแก้ใหม่ ให้แก้ทั้ง save, load และการเก็บกวาดข้อมูล
- Layer มีฟิลด์เสริม keys, mask, blend, group, origin (ข้อความ PSD) และ offset (วินาทีในวิดีโอต้นทาง) sample() ใช้ keys ก่อน preset เมื่อ property มีคีย์ การแก้ค่าของ property ที่มีคีย์ใน main.tsx update() จะกลายเป็นคีย์ที่หัวอ่าน
- Layer.clips (Clip: id, phase, kind, start/duration นับจากต้นเลเยอร์, strength %, amount/ease/angle/period ของ preset) เป็นแหล่งจริงของ Motion เมื่อมีค่า sample() ใช้ clipsOf(l) ซึ่งแปลงจาก motion In/Loop/Out (fromMotion) เมื่อยังไม่มี clips งานเก่าจึงเล่นเหมือนเดิม ก้อนเป็น offset บวกกัน (shift) ท่าเข้าค้างท่าแรกก่อนเริ่ม ท่าออกค้างท่าสุดท้ายหลังจบ Light Sweep เป็นก้อน Loop ที่ไม่ขยับ transform วาดด้วย glint() ใน assets.ts และส่งออกด้วย aeSweeps ใน aescript.ts ตัวสร้างงาน (auto/choreo/direction) ยังเขียน motion แล้ว applyPlan ของ Director แปลงเป็น clips ถ้าแก้ motion ของเลเยอร์ที่มี clips แล้วจะไม่มีผล
- เอฟเฟกต์รอบ 21 ธ.ค. (ข้อ 2): Wipe/Iris (In/Out, reveals() + masked() ใน assets.ts, AE Linear/Iris Wipe), Beat Hit (Loop, Clip.hits เป็นเวลาในเลเยอร์ เติมจาก beatGrid ใน clipOps.ts ที่ main.tsx ตั้งจากเพลง), Project.camera (Clip[] ชื่อใน cameraMoves, cameraAt/posed ใน model.ts, ความลึกจากลำดับเลเยอร์หรือ Layer.depth, AE kit bake กล้องเข้าคีย์เลเยอร์), Project.motionBlur (ค่าเริ่มต้นเปิด, draw() วาดหลายสำเนาในชัตเตอร์ 1/60 วินาที), Layer.skewX/skewY/anchor ผ่าน matrixOf() ที่ใช้ร่วมกันระหว่าง draw, hit และกรอบ Transform; Layer.group คือกลุ่ม (เลเยอร์ติดกันที่ชื่อกลุ่มเดียวกัน)
- Path (Clip.kind "Path", phase Loop): Clip.path เป็น PathPoint[] (x/y เป็นพิกเซลจากตำแหน่งเลเยอร์ ณ ต้นก้อน, i/o เป็น handle Bézier สัมพัทธ์กับจุด), Clip.orient หมุนตามทิศ; pathAt/bezier/defaultPath ใน model.ts วัดตามความยาวเส้นจึงเร็วสม่ำเสมอ ค้างจุดแรกก่อนก้อนและจุดสุดท้ายหลังก้อน; การแก้เส้นทางแบบ pure อยู่ใน src/paths.ts และตัวแก้บน Canvas คือ src/pathEditor.tsx (แสดงเมื่อเลือกก้อน Path ไม่รวมผลกล้อง)
- ชื่อแอปที่แสดงคือ MOTIONKIT (หัวแอป, title, ชื่อไฟล์ส่งออกเริ่มต้น) ชื่อโฟลเดอร์และไฟล์ .command ยังเป็นชื่อเดิม
- Motion.kind เป็นชื่อ preset หรือชื่อท่าใน library.ts ("Pop Overshoot" ฯลฯ ห้ามตั้งชื่อซ้ำ preset) ท่า Library คำนวณเป็น offset บนกรอบอ้างอิง 1920×1080 ใช้ amount เป็น Strength %
- Multi-select อยู่ใน main.tsx (picked/ids, Studio.ids/pick) update() ใช้ motion/blend/hidden กับทุกเลเยอร์ที่เลือก
- Layer.locked มาจากชิ้นที่ล็อกใน AI Layer Review; Director ไม่แตะเลเยอร์ที่ locked, มีคีย์ หรือซ่อน
- direct() (library.ts, ไม่ได้ใช้ใน compose แล้ว) เปลี่ยนเฉพาะเลเยอร์ที่มีบทบาทในชื่อ ("Role · name") และ In เป็นท่าเคลื่อนที่ ไม่แตะ Fade (ชิ้นที่ล็อก), Background และเลเยอร์ที่มีคีย์แล้ว
- Motion preset ใหม่ In → Rise (เลื่อน + จางเข้า) ใช้กับข้อความและโลโก้ AE kit ได้เพราะส่งออกจาก sample()
- Smart มี split และ layout ถ้ามี split ฟังก์ชัน prepare จะข้ามไฟล์และใช้ prepareSplit, compose จะใช้ choreograph เมื่อ source.book มีค่า
- งานสร้างอัตโนมัติมีสองทางเข้า ทั้งปุ่มสร้างทันทีใน bring และดูตัวอย่างแล้วเลือกใช้ใน Setup → usePreview การเปลี่ยนแปลงต้องรองรับทั้งสองเส้นทาง

## งานถัดไป — AI Artwork Decomposition

### สถานะรอบแรก (สร้างแล้ว)

Import ภาพเดียว → **แยกเลเยอร์อัตโนมัติ · AI Layer Review** → ยืนยัน → Setup เลือกคง Layout เดิม/ให้ระบบจัดใหม่ → สร้างทันทีหรือดูตัวอย่าง หรือวางเป็นเลเยอร์อย่างเดียว ทดสอบในเบราว์เซอร์แล้วกับ JPG พื้นไล่สีและ PNG พื้นเรียบ ทั้งสองทางเข้า Undo/Redo และโหลดหลังรีเฟรช ยังไม่ได้ทดสอบ Export MP4/AE kit จากงานที่แยกเลเยอร์ ภาพถ่ายพื้นหลังซับซ้อน และงานลูกค้าจริง

การทำงานในเครื่อง: ย่อเป็น work ≤1024px → หาพื้นหลังจาก alpha หรือ region growing จากขอบ (k-means สีขอบ + เกณฑ์ต่างสีเพื่อนบ้าน) → dilate จัดกลุ่ม แล้วรวมบรรทัดข้อความ → จำแนกบทบาทด้วยกฎ (เส้นขอบ/พื้นที่, ความแปรปรวนสีด้านใน, ตำแหน่ง) → Clean Plate ด้วย push-pull + grain → เจาะช่องในตัวอักษร → ตอนยืนยันตัดภาพเต็มความละเอียด ปรับ alpha ที่ขอบตามระยะสีจาก Plate และ decontaminate สี ผลประกอบกลับ (accuracy) แสดงในหน้า Review

งานถัดไปที่แนะนำ: เสียบโมเดลจริงผ่าน Analyzer (SAM สำหรับ Mask, OCR ไทย, Inpainting) โดยคงสัญญา Decomposition, ตรวจภาพถ่ายพื้นหลังซับซ้อนและเงา, แปรงขอบนุ่ม/undo ในหน้า Review, Export MP4 + ffprobe จากงานที่แยก, ทดสอบกับผู้ใช้เทียบก่อน/หลังบนภาพจำลองป้าย

### ช่องว่างก่อนรอบแรก (บันทึกไว้อ้างอิง)

ตอนนี้ importArt แปลง JPG/PNG หนึ่งไฟล์เป็นหนึ่งเลเยอร์ ส่วน analyze เดาบทบาทด้วยชื่อไฟล์ ความทึบ รูปร่าง สี และผลจำแนกจาก MobileNet บทบาทที่รองรับคือ Product, Logo, Headline, CTA, Background และ Artwork การเลือกบทบาทเองเป็นการกำหนดให้ทั้งไฟล์ ยังไม่มีการตัดวัตถุ อ่าน OCR หรือสร้างภาพพื้นหลังที่ถูกบัง

**เป้าหมายรอบแรก** ให้เลือกภาพรวมหนึ่งใบ แล้วได้เลเยอร์ภาพพร้อม Alpha ที่ขยับแยกกันได้ ตำแหน่งเดิมต้องตรวจเทียบกับ Artwork ได้ก่อนเริ่มทำ Motion ผู้ใช้ต้องเลือกกลับไปใช้ภาพเดิมได้เสมอ

### ลำดับการทำงานที่เสนอ

1. ลาก JPG/PNG เข้า Import แล้วเลือก **แยกเลเยอร์ด้วย AI** โดยยังคงทางเลือกใช้ภาพเดิมและ Add layers
2. วิเคราะห์ตำแหน่งและบทบาท กำหนด Mask ให้แต่ละชิ้น แยกข้อความออกจากตัวสินค้าโดยระวังตัวหนังสือบนบรรจุภัณฑ์ที่ควรติดสินค้าไปด้วย
3. สร้าง Clean Plate โดยเติมเฉพาะบริเวณที่วัตถุบัง เก็บต้นฉบับแยกเสมอ พื้นที่ที่ไม่เคยเห็นเป็นการประมาณ ห้ามอ้างว่ากู้ข้อมูลต้นฉบับได้ครบ
4. เปิด **AI Layer Review** ให้เทียบ Original / Separated / Clean Plate เปิดปิดชิ้นงาน แก้ Mask รวมชิ้น เปลี่ยนบทบาท และล็อกส่วนสำคัญก่อนยืนยัน
5. เลือกคง Layout เดิมหรือให้ระบบจัดใหม่ เลือกสื่อ ระยะเวลาและสไตล์ ลองพรีวิว แล้วส่ง Layer ที่อนุมัติไปยัง Editor
6. ตรวจงานบนจอเป้าหมาย ส่งออกไฟล์โฆษณาและ Mock up แยกกัน

### จุดเริ่มต้นทางเทคนิคสำหรับ Claude

เริ่มจากเส้นทางข้อมูลด้วยชุดทดสอบที่มีภาพรวม ภาพโปร่งใส และพื้นหลังที่รู้คำตอบก่อน จากนั้นเชื่อมโมเดลจริง วิธีนี้ช่วยแยกปัญหาคุณภาพ Mask ออกจากบั๊กเรื่องตำแหน่งและเวลา อย่าแสดงผลจากชุดทดสอบเป็นผลวิเคราะห์ของ AI

เสนอให้เพิ่มโมดูลแยก เช่น `src/decomposition.ts` และ `src/LayerReview.tsx` ตัวอย่างสัญญาข้อมูลด้านล่างยังไม่ได้สร้างในโค้ด

```ts
type Part = {
  id: string
  role: Role
  box: { x: number, y: number, width: number, height: number }
  mask: Blob
  confidence?: number
  recognizedText?: string
  locked: boolean
}
type Decomposition = {
  original: Blob
  width: number
  height: number
  parts: Part[]  // foreground first, excluding the clean plate
  cleanPlate?: Blob
}
type Analyzer = (file: File, signal: AbortSignal) => Promise<Decomposition>
```

- กำหนดให้ box เป็นพิกเซลของภาพต้นฉบับหลังปรับทิศทางภาพ และ mask เป็น Alpha ในกรอบเดียวกัน สร้างชิ้นภาพจาก RGB ต้นฉบับกับ Alpha แล้วใช้ asset() สร้างภาพย่อและเก็บใน Assets
- หากคง Layout เดิม ให้ W,H เป็นขนาดจอ และ k = min(W / sourceWidth, H / sourceHeight) คำนวณจุดกึ่งกลาง x = (W − sourceWidth × k) / 2 + (box.x + box.width / 2) × k ทำแบบเดียวกันกับ y และตั้ง scale = 100 × k เมื่อชิ้นภาพยังมีความละเอียดต้นฉบับ
- ส่งชิ้นงานเข้า prepare ก่อน compose โดยแยกโหมดคงตำแหน่งออกจากการจัดใหม่ ถ้าใส่ชิ้นทั้งหมดลง items โดยไม่มีข้อมูลกลุ่ม ระบบอาจแยกสินค้าไปคนละฉาก ใช้แนวทาง groups ของ PSD เป็นจุดเริ่มและระวังไม่ใส่พื้นหลังซ้ำ
- เพิ่มทางสำรองเมื่อวิเคราะห์ไม่ได้ ยกเลิกได้ ไม่แก้โปรเจกต์จนกว่าจะยืนยัน และไม่ทิ้งไฟล์ชั่วคราวใน IndexedDB
- ถ้าจะใช้ OCR ให้เก็บชิ้นภาพตัวอักษรเดิมเป็นค่าเริ่มต้น เสนอข้อความแก้ไขได้เป็นตัวเลือกหลังผู้ใช้ตรวจคำ ฟอนต์ และการจัดบรรทัด โดยเฉพาะไทย ราคา โปรโมชัน และข้อกำหนด
- หากเพิ่ม Presenter, Price, Decoration หรือ Disclaimer ให้ขยาย Role และจุดจัดกลุ่มใน compose พร้อมกัน มิฉะนั้นชิ้นงานอาจไม่เข้าฉาก
- จุดที่ควรตรวจเพิ่มในระบบเดิมคือช็อตขยายสินค้าอาจครอปโลโก้ การวางข้อความบนพื้นหลังซับซ้อน และต้นทุนหน่วยความจำเมื่อเก็บ Canvas ขนาดใหญ่หลายฉาก

### ตัวเลือกเทคโนโลยีและข้อมูลลูกค้า

แนวทางที่เคยเสนอคือใช้โมเดลวิเคราะห์ภาพร่วมกับ [SAM 3](https://ai.meta.com/research/sam3/) สำหรับ Mask, [OCR ที่รองรับภาษาไทย](https://docs.cloud.google.com/vision/docs/languages) และโมเดล Inpainting สำหรับพื้นหลัง ทั้งหมดเป็นตัวเลือกที่ต้องประเมิน ยังไม่มีการเชื่อมต่อ ติดตั้ง หรือทดสอบกับงานลูกค้า

ประเมินวิธีทำงานในเครื่องก่อน หากต้องใช้ GPU หรือบริการภายนอก อาจแยก Python/FastAPI ออกจากหน้าเว็บ GitHub Pages รองรับเฉพาะส่วน static วาง secret ที่เซิร์ฟเวอร์เท่านั้น ระบุค่าใช้จ่ายต่อภาพ ระยะเวลาเก็บไฟล์ สิทธิ์ใช้งานโมเดล การลบไฟล์ และขออนุมัติก่อนส่ง Artwork ลูกค้าออกจากเครื่อง ไม่ควรใส่ไฟล์ลูกค้าลง public หรือ Git

### เกณฑ์ตรวจรับที่เสนอ

- ทดสอบภาพสินค้าบนพื้นเรียบ ภาพวัตถุซ้อนกัน ภาพมีข้อความไทยขนาดเล็ก และภาพที่มีเงาหรือวัตถุโปร่งใส ใช้ภาพที่มีสิทธิ์ทดสอบและภาพต้นฉบับแบบเลเยอร์เพื่อเปรียบเทียบ
- ปิด Motion แล้วประกอบภาพกลับ เทียบตำแหน่ง ขอบ ข้อความ และสีแบรนด์กับต้นฉบับ ขยับสินค้าเพื่อหารอยซ้ำ เงาค้าง และช่องว่างบน Clean Plate
- ผู้ใช้แก้ผลวิเคราะห์ที่ผิดได้ ล็อกโลโก้ ราคา และข้อความบังคับได้ ตรวจว่าไม่เกิดการสร้างข้อความโฆษณาใหม่โดยพลการ
- ทดลองยกเลิก เปิดงานเดิม Undo/Redo บันทึกและโหลดใหม่ ตรวจทั้งสร้างโดยตรงกับเลือกจากพรีวิว
- ตรวจวิดีโอจริงทั้ง 16:9, 9:16 และจอพิเศษ ดูเฟรมแรก รอยต่อ ช่วงอ่าน CTA เฟรมสุดท้าย เสียง และ Mock up เทียบกับพรีวิว ตรวจไฟล์ด้วย ffmpeg หรือ ffprobe ถ้ามี
- รัน npm test และ npm run build ทุกครั้งที่ส่งมอบ พร้อมรายงานสิ่งที่ลองจริงและส่วนที่ยังไม่ได้ตรวจ

## แผนระยะถัดไปตามลำดับที่เสนอ

| ระยะ | ผลลัพธ์ที่ต้องการ |
| --- | --- |
| 1. แยกองค์ประกอบ | ไฟล์ภาพรวมหนึ่งใบเป็นชุดชิ้นภาพโปร่งใสพร้อมบทบาทและตำแหน่ง |
| 2. Clean Plate | ตรวจพื้นหลังที่สร้างทดแทนและแก้บริเวณที่ต้องเติมใหม่ได้ |
| 3. Layer Review และ Brand Protection | แก้ Mask, OCR แบบเลือกใช้, ล็อกแบรนด์และข้อความสำคัญ พร้อมเก็บผลตรวจ |
| 4. Motion Director | เลือกช็อตตามประเภทสินค้า เนื้อหา จังหวะเพลง และเวลาอ่าน ทดลองหลายแนวจากงานเดียวกัน |
| 5. Auto Resize | ใช้สเปกที่ยืนยันแล้วของแต่ละสื่อ จัดองค์ประกอบใหม่ตาม Safe Area และตรวจข้อความล้น |
| 6. Batch Export | เลือกหลายสื่อ จัดคิวงาน แยกชื่อไฟล์โฆษณากับ Mock up และรายงานงานที่ผิดพลาดให้ลองใหม่ |

เป้าหมายระยะยาวคือ Key Visual หนึ่งใบสร้างแคมเปญหลายจอ ทีมกราฟิกยังควบคุมและตรวจทุกชิ้นก่อนส่งลูกค้าได้
