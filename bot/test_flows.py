"""Bot oqimlari (Telegram'ga ulanmasdan): haqiqiy Dispatcher + soxta Telegram sessiyasi.
Ishga tushirish (bot/ papkasida):  python -m unittest test_flows -v
Firestore'ga faqat o'qish so'rovlari bo'lishi mumkin (markazlar ro'yxati); hech narsa yozilmaydi."""
import asyncio
import os
import unittest
from datetime import datetime

os.environ.setdefault("LOG_LEVEL", "WARNING")

from aiogram import Bot, Dispatcher  # noqa: E402
from aiogram.client.default import DefaultBotProperties  # noqa: E402
from aiogram.client.session.base import BaseSession  # noqa: E402
from aiogram.enums import ParseMode  # noqa: E402
from aiogram.exceptions import TelegramForbiddenError, TelegramRetryAfter  # noqa: E402
from aiogram.methods import AnswerCallbackQuery, DeleteMessage, GetChatMember, GetMe, SendMessage, SendPhoto  # noqa: E402
from aiogram.types import (  # noqa: E402
    CallbackQuery,
    Chat,
    ChatMemberLeft,
    ChatMemberMember,
    ChatMemberUpdated,
    Message,
    PhotoSize,
    Update,
    User,
)

import main as m  # noqa: E402

CHANNEL = Chat(id=-1001, type="channel", username=m.REQUIRED_CHANNEL, title="Kanal")
BOT_USER = User(id=42, is_bot=True, first_name="YaqinDars", username="yaqindars_bot")


class FakeSession(BaseSession):
    """Telegram o'rniga: so'rovlarni yozib boradi, kerakli javobni qaytaradi."""

    def __init__(self):
        super().__init__()
        self.calls = []
        self.members: set[int] = set()  # kanalga obuna bo'lganlar
        self.blocked: set[int] = set()  # botni bloklaganlar
        self.flood_once: set[int] = set()  # bir marta «kuting» qaytaradi

    async def make_request(self, bot, method, timeout=None):
        chat = getattr(method, "chat_id", None)
        if isinstance(method, (SendMessage, SendPhoto)):
            if chat in self.blocked:
                raise TelegramForbiddenError(method=method, message="Forbidden: bot was blocked by the user")
            if chat in self.flood_once:
                self.flood_once.discard(chat)
                raise TelegramRetryAfter(method=method, message="Too Many Requests", retry_after=0)
        self.calls.append(method)
        if isinstance(method, SendPhoto):
            return Message(message_id=len(self.calls), date=datetime.now(), chat=Chat(id=chat, type="private"),
                           photo=[PhotoSize(file_id="FILE1", file_unique_id="u1", width=10, height=10)])
        if isinstance(method, GetChatMember):
            u = User(id=method.user_id, is_bot=False, first_name="U")
            return ChatMemberMember(user=u) if method.user_id in self.members else ChatMemberLeft(user=u)
        if isinstance(method, SendMessage):
            return Message(message_id=len(self.calls), date=datetime.now(), chat=Chat(id=method.chat_id, type="private"), text=method.text)
        if isinstance(method, (AnswerCallbackQuery, DeleteMessage)):
            return True
        if isinstance(method, GetMe):
            return BOT_USER
        return True

    async def close(self):
        pass

    async def stream_content(self, *a, **k):  # pragma: no cover
        yield b""


def user(uid: int) -> User:
    return User(id=uid, is_bot=False, first_name="Ota")


def msg(uid: int, text: str) -> Update:
    return Update(update_id=1, message=Message(message_id=1, date=datetime.now(), chat=Chat(id=uid, type="private"), from_user=user(uid), text=text))


def cb(uid: int, data: str) -> Update:
    mess = Message(message_id=5, date=datetime.now(), chat=Chat(id=uid, type="private"), from_user=BOT_USER, text="…")
    return Update(update_id=2, callback_query=CallbackQuery(id="c1", from_user=user(uid), chat_instance="x", data=data, message=mess))


def left(uid: int) -> Update:
    return Update(update_id=3, chat_member=ChatMemberUpdated(
        chat=CHANNEL, from_user=user(uid), date=datetime.now(),
        old_chat_member=ChatMemberMember(user=user(uid)), new_chat_member=ChatMemberLeft(user=user(uid))))


class FlowTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.loop = asyncio.new_event_loop()
        cls.dp = Dispatcher()
        cls.dp.include_router(m.router)
        cls.dp.include_router(m.fallback_router)

    @classmethod
    def tearDownClass(cls):
        cls.loop.close()

    def setUp(self):
        self.s = FakeSession()
        self.bot = Bot("123:TEST", session=self.s, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
        m._sub_cache.clear()
        # /start statistikasi haqiqiy Firestore'ga yozilmasin — yozib boramiz
        self.counted = []
        self._orig_count = m._count_start
        m._count_start = self.counted.append

    def tearDown(self):
        m._count_start = self._orig_count

    def feed(self, update: Update):
        self.loop.run_until_complete(self.dp.feed_update(self.bot, update))

    def sent(self):
        return [c for c in self.s.calls if isinstance(c, SendMessage)]

    def buttons(self):
        out = []
        for c in self.sent():
            kb = c.reply_markup
            for row in getattr(kb, "inline_keyboard", None) or []:
                out.extend(row)
        return out

    def assert_valid_buttons(self):
        for b in self.buttons():
            if b.web_app:
                self.assertTrue(b.web_app.url.startswith("https://") and "t.me/" not in b.web_app.url, b.web_app.url)

    # --- ssenariylar ---
    def test_not_subscribed_start_shows_gate(self):
        self.feed(msg(1001, "/start"))
        sent = self.sent()
        self.assertEqual(len(sent), 1)
        self.assertIn("obuna", sent[0].text.lower())
        urls = [b.url for b in self.buttons() if b.url]
        self.assertEqual(urls, [f"https://t.me/{m.REQUIRED_CHANNEL}"])
        self.assertTrue(any(b.callback_data == "sub:start" for b in self.buttons()))
        self.assert_valid_buttons()

    def test_press_done_before_subscribing_shows_alert(self):
        self.feed(cb(1002, "sub:start"))
        ans = [c for c in self.s.calls if isinstance(c, AnswerCallbackQuery)]
        self.assertTrue(ans and ans[0].show_alert)
        self.assertEqual(self.sent(), [])

    def test_subscribe_then_press_done_shows_welcome(self):
        self.s.members.add(1003)
        self.feed(cb(1003, "sub:start"))
        texts = " ".join(c.text for c in self.sent())
        self.assertIn("Assalomu alaykum", texts)
        self.assertIn("YaqinDars", texts)
        self.assert_valid_buttons()

    def test_subscribed_start_goes_straight_to_welcome(self):
        self.s.members.add(1004)
        self.feed(msg(1004, "/start"))
        self.assertEqual(len(self.sent()), 2)
        self.assertNotIn("obuna bo‘ling", self.sent()[0].text)
        self.assert_valid_buttons()

    def test_leaving_channel_clears_cache_and_asks_again(self):
        uid = 1005
        self.s.members.add(uid)
        self.feed(msg(uid, "/start"))  # obunachi sifatida eslab qolindi
        self.assertIn(uid, m._sub_cache)
        self.s.members.discard(uid)
        self.s.calls.clear()
        self.feed(left(uid))
        self.assertNotIn(uid, m._sub_cache)
        self.assertIn("kanalidan chiqdingiz", self.sent()[0].text)
        self.assert_valid_buttons()
        self.s.calls.clear()
        self.feed(msg(uid, "/start"))  # endi yana obuna so'raladi (10 daqiqa kutmasdan)
        self.assertIn("obuna", self.sent()[0].text.lower())

    def test_admin_is_not_gated(self):
        admin = sorted(m.ADMIN_IDS)[0]
        self.feed(msg(admin, "/start"))
        self.assertFalse(any(isinstance(c, GetChatMember) for c in self.s.calls))
        self.assertEqual(len(self.sent()), 2)

    def test_menu_buttons_are_gated_and_work_after_subscribe(self):
        self.feed(msg(1006, m.BTN_OPEN))
        self.assertIn("obuna", self.sent()[0].text.lower())
        self.s.members.add(1006)
        self.s.calls.clear()
        self.feed(msg(1006, m.BTN_OPEN))
        self.assertIn("Ilovani ochish", self.sent()[0].text)
        self.assert_valid_buttons()

    def test_teacher_gate_continues_to_teacher(self):
        self.feed(msg(1007, m.BTN_TEACHER))
        self.assertTrue(any(b.callback_data == "sub:teacher" for b in self.buttons()))

    def test_short_menu_labels_and_old_labels_still_work(self):
        self.assertLessEqual(len(m.BTN_ADMIN), 14)
        self.assertLessEqual(len(m.BTN_TEACHER), 18)
        for label in (m.BTN_ADMIN, m.OLD_BTN_ADMIN):
            self.s.calls.clear()
            self.feed(msg(1012, label))
            self.assertIn("Bog‘lanish", self.sent()[0].text)

    def test_registration_short_reply_with_edit_button_and_photos(self):
        import json
        added, attached = [], []

        class FakeCenters:
            def add(self, doc):
                added.append(doc)
                class R:
                    id = "c-new"
                return None, R()

        async def no_centers(uid):
            return []

        async def no_notify(*a):
            return None
        raw = json.dumps({"v": 1, "t": "oddiy", "k": "center", "n": "Eimtihon", "p": "+998901234567", "a": "",
                          "la": 40.35, "lo": 71.28, "g": [["SAT", "Du,Se", "19:30–21:30", 600000, 6]],
                          "ph": ["AbCdEf0123456789xyzW"]}, ensure_ascii=False)
        saved = m.CENTERS, m.owner_centers, m.notify_admins_new_center, m.attach_reg_photos
        m.CENTERS, m.owner_centers, m.notify_admins_new_center = FakeCenters(), no_centers, no_notify
        m.attach_reg_photos = lambda cid, ids: attached.append((cid, ids)) or len(ids)
        try:
            ok, _ = self.loop.run_until_complete(m.register_center(self.bot, user(1013), raw))
        finally:
            m.CENTERS, m.owner_centers, m.notify_admins_new_center, m.attach_reg_photos = saved
        self.assertTrue(ok)
        self.assertNotIn("photoIds", added[0])
        self.assertEqual(attached, [("c-new", ["AbCdEf0123456789xyzW"])])
        sent = self.sent()
        self.assertEqual(len(sent), 1)  # panel (➖/➕) endi yuborilmaydi
        self.assertIn("qabul qilindi", sent[0].text)
        self.assertLess(len(sent[0].text), 200)
        btns = self.buttons()
        self.assertEqual([(b.text, b.web_app.url) for b in btns], [("✏️ Tahrirlash", m.OWNER_URL)])
        self.assert_valid_buttons()

    def test_start_is_counted_for_stats(self):
        self.feed(msg(1009, "/start"))  # obuna bo'lmagan — baribir sanaladi
        self.s.members.add(1010)
        self.feed(msg(1010, "/start"))
        self.loop.run_until_complete(asyncio.sleep(0.05))  # fon vazifasi tugasin
        self.assertEqual(sorted(self.counted), [1009, 1010])

    def test_extra_admin_from_firestore_gets_panel(self):
        class Snap:
            exists = True
            def to_dict(self):
                return {"ids": [111222333, "notanumber"]}

        class Doc:
            def get(self):
                return Snap()

        orig_doc, orig_ids = m.ADMINS_DOC, set(m.ADMIN_IDS)
        m.ADMINS_DOC = Doc()
        try:
            self.feed(msg(111222333, "/admin"))
            self.assertEqual(self.sent(), [])  # hali admin emas — javob yo'q
            self.assertEqual(m.load_extra_admins(), {111222333})
            self.feed(msg(111222333, "/admin"))
            self.assertTrue(any(b.text.startswith("📊 Admin panel") for b in self.buttons()))
            self.assertTrue(orig_ids <= m.ADMIN_IDS)  # .env adminlari saqlanadi
        finally:
            m.ADMINS_DOC = orig_doc
            m.ADMIN_IDS.clear()
            m.ADMIN_IDS.update(orig_ids)

    def test_teacher_has_inline_register_and_guide(self):
        self.s.members.add(1011)

        async def no_centers(uid):
            return []
        orig = m.owner_centers
        m.owner_centers = no_centers
        try:
            self.feed(msg(1011, m.BTN_TEACHER))
        finally:
            m.owner_centers = orig
        sent = self.sent()[-1]
        self.assertIn(m.GUIDE_URL, sent.text)
        self.assertLess(len(sent.text), 260)  # qisqa
        btns = self.buttons()
        self.assertTrue(any(b.web_app and b.web_app.url == m.REGISTER_URL for b in btns))  # inline, reply emas
        self.assertTrue(any(b.url == m.GUIDE_URL for b in btns))
        self.assertIsInstance(sent.reply_markup, m.InlineKeyboardMarkup)
        self.assert_valid_buttons()

    def _run_registration(self, init_data: str):
        updates, calls = [], []

        class Ref:
            id = "r1"
            def update(self, patch):
                updates.append(patch)

        async def fake_claim(ref, check, patch):
            return {"status": "pending", "initData": init_data, "payload": "{}"}

        async def fake_register(bot, user, raw):
            calls.append((user.id, raw))
            return True, "qabul qilindi"
        oc, orr = m.claim_if, m.register_center
        m.claim_if, m.register_center = fake_claim, fake_register
        try:
            self.loop.run_until_complete(m.process_registration_doc(self.bot, Ref()))
        finally:
            m.claim_if, m.register_center = oc, orr
        return updates[-1], calls

    def test_inline_registration_rejects_forged_initdata(self):
        upd, calls = self._run_registration("user=%7B%22id%22%3A1%7D&hash=soxta")
        self.assertEqual(upd["status"], "error")
        self.assertEqual(calls, [])

    def test_inline_registration_with_valid_initdata(self):
        import hashlib, hmac, json, time
        from urllib.parse import urlencode
        fields = {"auth_date": str(int(time.time())), "query_id": "AAE", "user": json.dumps({"id": 777001, "first_name": "Ali"})}
        check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
        secret = hmac.new(b"WebAppData", m.BOT_TOKEN.encode(), hashlib.sha256).digest()
        fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        upd, calls = self._run_registration(urlencode(fields))
        self.assertEqual(upd["status"], "done")
        self.assertEqual(calls, [(777001, "{}")])

    def _broadcast(self, doc: dict, recipients: list[int], cancel_after_check: bool = False):
        store = dict(doc)
        checks = {"n": 0}

        class Ref:
            id = "b1"
            def get(self):
                checks["n"] += 1
                class Snap:
                    exists = True
                    def to_dict(_s):
                        d = dict(store)
                        if cancel_after_check and checks["n"] > 1:
                            d["status"] = "cancelled"
                        return d
                return Snap()
            def update(self, patch):
                store.update({k: v for k, v in patch.items() if not hasattr(v, "__class__") or isinstance(v, (int, str, float, list, dict, type(None)))})

        orig_r, orig_delay = m.broadcast_recipients, m.BROADCAST_DELAY
        m.broadcast_recipients = lambda audience, creator: recipients
        m.BROADCAST_DELAY = 0
        try:
            self.loop.run_until_complete(m.process_broadcast(self.bot, Ref()))
        finally:
            m.broadcast_recipients, m.BROADCAST_DELAY = orig_r, orig_delay
        return store

    def test_broadcast_counts_blocked_and_retries(self):
        admin = sorted(m.ADMIN_IDS)[0]
        self.s.blocked.add(2002)
        self.s.flood_once.add(2003)
        doc = {"status": "pending", "createdBy": admin, "audience": "all", "text": "Yangi markazlar <qo'shildi>",
               "buttonText": "Ilovani ochish", "buttonUrl": "https://yaqindars-i9ml.vercel.app/"}
        out = self._broadcast(doc, [2001, 2002, 2003, 2004])
        self.assertEqual((out["status"], out["sent"], out["blocked"], out["failed"], out["total"]), ("done", 3, 1, 0, 4))
        texts = [c for c in self.sent() if c.chat_id in (2001, 2003, 2004)]
        self.assertEqual(len(texts), 3)
        self.assertEqual(texts[0].text, "Yangi markazlar <qo'shildi>")  # matn o'zgarmaydi (HTML emas)
        self.assertEqual(texts[0].reply_markup.inline_keyboard[0][0].url, "https://yaqindars-i9ml.vercel.app/")
        self.assertTrue(any(c.chat_id == admin and "yetdi" in c.text for c in self.sent()))  # adminga hisobot

    def test_broadcast_photo_uploaded_once(self):
        import base64
        admin = sorted(m.ADMIN_IDS)[0]
        photo = "data:image/jpeg;base64," + base64.b64encode(bytes([0xFF, 0xD8, 0xFF]) + b" rasm").decode()
        out = self._broadcast({"status": "pending", "createdBy": admin, "audience": "all", "text": "Rasmli", "photo": photo}, [3001, 3002, 3003])
        photos = [c for c in self.s.calls if isinstance(c, SendPhoto)]
        self.assertEqual(out["sent"], 3)
        self.assertNotIsInstance(photos[0].photo, str)  # birinchisi fayl
        self.assertEqual([p.photo for p in photos[1:]], ["FILE1", "FILE1"])  # qolganlari file_id bilan

    def test_broadcast_cancel_and_non_admin(self):
        admin = sorted(m.ADMIN_IDS)[0]
        out = self._broadcast({"status": "pending", "createdBy": admin, "audience": "all", "text": "x"},
                              list(range(4000, 4000 + m.BROADCAST_CHECK_EVERY * 3)), cancel_after_check=True)
        self.assertEqual(out["sent"], m.BROADCAST_CHECK_EVERY)  # birinchi tekshiruvda to'xtadi
        self.s.calls.clear()
        out = self._broadcast({"status": "pending", "createdBy": 999999, "audience": "all", "text": "x"}, [5001])
        self.assertEqual(out["status"], "error")
        self.assertEqual(self.sent(), [])

    def test_help_and_admin_contact(self):
        self.feed(msg(1008, "/help"))
        self.assertTrue(self.sent())
        self.s.calls.clear()
        self.feed(msg(1008, m.BTN_ADMIN))
        urls = [b.url for b in self.buttons() if b.url]
        self.assertTrue(any("t.me/" in u for u in urls))
        self.assert_valid_buttons()


if __name__ == "__main__":
    unittest.main()
