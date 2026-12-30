# Builds the starter catalog from the 11 handwritten shop pages.
# Quantity and price are intentionally omitted.
import json
from pathlib import Path

def row(page, name, name_ur, typ, segment, unit, uncertain, note, size=""):
    item = {
        "page": page,
        "name": name,
        "nameUr": name_ur,
        "type": typ,
        "segment": segment,
        "unit": unit,
        "uncertain": uncertain,
        "note": note,
    }
    if size:
        item["sizeLabel"] = size
    return item

T = "TRADE_ITEM"
R = "RAW_MATERIAL"
F = "FINISHED"
P = "PERFUME"
RAW = "RAW"
CAPS = "CAPS"
ACC = "ACCESSORY"

rows = []

# Page 1 — price list. Prices are not copied.
rows += [
    row(1, "Talmeen", "تلمین", T, P, "pcs", True, "Price-list name; confirm spelling"),
    row(1, "Afghan", "افغان", T, P, "pcs", False, "Named item on the price list"),
    row(1, "Al Rahab", "الرہاب", T, P, "pcs", True, "Price-list name; confirm spelling"),
    row(1, "Manj", "منج", T, P, "pcs", True, "Price-list name; confirm spelling"),
    row(1, "Premium bottle", "قیمتی والی بوتل", T, ACC, "pcs", False, "Sold bottle on the price list"),
    row(1, "Cap", "کیپ", T, CAPS, "pcs", False, "Cap on the price list"),
    row(1, "Al Farooq cap code 65", "الفاروق کیپ کوڈ 65", T, CAPS, "pcs", True, "Cap code; name may be الفاروق"),
    row(1, "Al Oud cap code 56", "العود کیپ کوڈ 56", T, CAPS, "pcs", True, "Cap code on the price list"),
    row(1, "Al Oud cap code 57", "العود کیپ کوڈ 57", T, CAPS, "pcs", True, "Cap code on the price list"),
    row(1, "Al Oud cap code 50", "العود کیپ کوڈ 50", T, CAPS, "pcs", True, "Cap code on the price list"),
    row(1, "Al Oud cap code 54", "العود کیپ کوڈ 54", T, CAPS, "pcs", True, "Cap code on the price list"),
    row(1, "Al Oud cap code 52", "العود کیپ کوڈ 52", T, CAPS, "pcs", True, "Cap code on the price list"),
]

# Page 2 — caps, rumals, bulk oud. Stock counts are not copied.
rows += [
    row(2, "Al Waoq", "الواووق", T, P, "pcs", True, "Name at top of stock page; confirm spelling"),
    row(2, "Bagri cap", "بگڑی کیپ", T, CAPS, "pcs", True, "Cap name"),
    row(2, "Bin Kamal cap", "بن کمال کیپ", T, CAPS, "pcs", False, "Cap name"),
    row(2, "Hawadar cap", "ہوا دار کیپ", T, CAPS, "pcs", False, "Cap name"),
    row(2, "Makki special rumal", "مکی خاص رومال", T, ACC, "pcs", False, "Rumal"),
    row(2, "Makki light rumal", "مکی لائٹ والا رومال", T, ACC, "pcs", False, "Rumal"),
    row(2, "Rumal M", "رومال M", T, ACC, "pcs", False, "Rumal size M"),
    row(2, "Rumal B large", "رومال B بڑا", T, ACC, "pcs", False, "Rumal size B"),
    row(2, "Barkati cap", "برکاتی کیپ", T, CAPS, "pcs", False, "Cap name"),
    row(2, "Zam Zam cap", "زم زم کیپ", T, CAPS, "pcs", True, "Cap name"),
    row(2, "Tara cap", "تارا کیپ", T, CAPS, "pcs", False, "Cap name"),
    row(2, "Makki oud", "مکی عود", R, RAW, "tola", False, "Bulk oud counted on the stock page"),
    row(2, "Oud", "عود", R, RAW, "tola", False, "Bulk oud; several stock lines share this name"),
]

# Page 3
rows += [
    row(3, "Murakkab Kaaba", "مرکب کعبہ", R, RAW, "tola", False, "Compound / murakkab"),
    row(3, "Compound Kaaba plain", "کمپاؤنڈ کعبہ سادہ", R, RAW, "tola", False, "Compound"),
    row(3, "Janamaz", "جائے نماز", T, ACC, "pcs", False, "Prayer mat"),
    row(3, "Janamaz second line", "جائے نماز دوسری لائن", T, ACC, "pcs", True, "Second janamaz line; confirm if a different size"),
    row(3, "Ihram", "احرام", T, ACC, "pcs", False, "Ihram cloth"),
    row(3, "Ghilaf", "غلاف", T, ACC, "pcs", False, "Cover / ghilaf"),
    row(3, "Bottle 3ml", "بوتل 3ml", R, RAW, "pcs", False, "Packing bottle", "3ml"),
    row(3, "Bottle 6ml", "بوتل 6ml", R, RAW, "pcs", False, "Packing bottle", "6ml"),
    row(3, "Bottle 12ml", "بوتل 12ml", R, RAW, "pcs", False, "Packing bottle", "12ml"),
    row(3, "Bottle 24ml", "بوتل 24ml", R, RAW, "pcs", False, "Packing bottle", "24ml"),
    row(3, "Room spray", "روم سپرے", F, P, "pcs", True, "May be shop-packed or bought ready"),
]

def names(page, items, typ=T, segment=P, unit="pcs", note="Named fragrance"):
    out = []
    for name, name_ur, uncertain in items:
        out.append(row(page, name, name_ur, typ, segment, unit, uncertain, note))
    return out

rows += names(4, [
    ("Aseel Lal", "اصیل لال", False),
    ("Aseel Jaman", "اصیل جمن", True),
    ("Aseel Dham", "اصیل دھم", True),
    ("Aseel Aala", "اصیل اعلیٰ", True),
    ("Ehsaas", "احساس", False),
    ("Al Rabab", "الرباب", True),
    ("Al Bukhari", "البخاری", False),
    ("Al Warqa", "الورقہ", True),
    ("Aseel", "اصیل", False),
    ("Al Taj", "التاج", False),
    ("Alif Zahra", "الف زہرہ", True),
    ("Afshan", "افشان", False),
    ("Airy Makki Sir", "ایری مکی سر", True),
    ("Al Rehma Dabo", "الرحمہ دبوہ", True),
    ("Airaj Dubai", "ایرج دہی", True),
    ("Afwa Makki Jammu", "افواہ مکی جموں", True),
    ("Rasakh Oud", "رساخ عود", True),
    ("Aweez Kareeh", "آویض کریہ", True),
    ("Anoshi Gulab", "انوشی گلاب", True),
    ("Ahmal Mitti", "احمل مٹی", True),
    ("Anwari One", "انوری ون", True),
    ("Ankashi", "انکشی", True),
    ("Ascalesi", "اسکلیسی", True),
    ("Auj", "اونج", True),
    ("Aswak", "اسواک", True),
    ("Al Faris", "الفارس", False),
    ("Antrial O", "انٹریل او", True),
    ("Al Har", "الہر", True),
    ("Amber Nasi Seer", "انبر نسی سیر", True),
    ("Ahraseen", "احرضین", True),
    ("Aish Jatash", "ایش جاتش", True),
    ("Antr Naqi Cream", "انٹر نقی کریم", True),
    ("Arba Kastoor", "اربع کٹور", True),
    ("Amour Peach Burn", "امور پچ برن", True),
    ("Azzaro Aala", "آزارو اعلیٰ", True),
    ("Azzaro World", "آزارو ورلڈ", True),
    ("Deedar Oud", "دیدار عود", True),
    ("Saar Madina", "صار مدینہ", True),
    ("Barfani", "برفانی", False),
    ("Blue City", "بلیو سٹی", True),
    ("Black Chocolate", "بلیک چاکلیٹ", False),
    ("Bagharat", "بغارات", True),
    ("Blue De Chill", "بلیو ڈی چیل", True),
    ("B-H", "B-H", False),
    ("Samreen Black", "سمرین بلیک", True),
    ("Bachcha Neel", "بچہ نیل", True),
    ("Burn Samee", "برن سمی", True),
    ("Blue Star", "بلیو سٹار", False),
    ("Neem Shell Oud", "نیم شیل عود", True),
    ("Bakhoor Arab", "بخور عرب", False),
    ("Bakhoor Saudi", "بخور سعودی", True),
    ("Bakhoor Faraghish", "بخور فراغش", True),
    ("Blue Oud", "بلیو عود", False),
])

rows += names(5, [
    ("Blue Larki", "بلیو لڑکی", True),
    ("Boss", "بوس", True),
    ("Blue Oud", "بلیو عود", False),
    ("Barkat", "برکت", False),
    ("Blue Faris", "بلیو فارس", True),
    ("Blue Captain", "بلیو کیپٹن", False),
    ("Blue Ajmal", "بلیو اجمل", False),
    ("Blue Dream", "بلیو ڈریم", False),
    ("Blue Amber Amli", "بلیو عنبر املی", True),
    ("Bilquis", "بلقیس", False),
    ("Black Bvlgari", "بلیک بلغاری", True),
    ("Blue Cochin", "بلیو کوچین", True),
    ("Baghi Cochin", "باغی کوچین", True),
    ("Blue Jeans", "بلیو جینز", False),
    ("Blue Berry", "بلیو بیری", True),
    ("Black Afghani", "بلیک افغانی", True),
    ("Toko", "ٹوکو", True),
    ("Dodo Black", "ڈوڈو بلیک", True),
    ("Bachcha Burn", "بچہ برن", True),
    ("Budh Burn", "بدھ برن", True),
    ("Batto Black", "پٹو بلیک", True),
    ("Burns", "برنس", True),
    ("Loaiz Black", "لوائز بلیک", True),
    ("Burn Zaar", "بری زار", True),
    ("Playboy", "پلے بوئے", True),
    ("Profeci", "پرو فیسی", True),
    ("Polo Sports", "پولو سپورٹس", True),
    ("Fab Snow", "فب سنو", True),
    ("Marji Talab", "مرجی طلاب", True),
    ("F Rose India", "فی روز انڈیا", True),
    ("Nageen Leather", "نگین لیدر", True),
    ("Faji Azal", "فجی عزل", True),
    ("Jazan Black", "جازان بلیک", True),
    ("Jazan Soshi", "جازان سوشی", True),
    ("Jazan Zabi", "جازان ذبی", True),
    ("Joop", "جوپ", True),
    ("Joop Jump", "جوپ جمپ", True),
    ("Taal", "طال", True),
    ("Jannat ul Baqi", "جنت البقیع", False),
    ("Jannat un Naeem", "جنت النعیم", False),
    ("Jaguar", "جیگوار", True),
    ("Blue Mausam", "بلیو موسم", True),
    ("Wasmeen", "واسمین", True),
    ("Jail Umar", "جیل عمر", True),
    ("Charlie Dank", "چارلی ڈانک", True),
    ("Jastari", "جسٹری", True),
    ("Joko Risk", "جوکو رسک", True),
])

rows += names(6, [
    ("Chambeli", "چنبیلی", False),
    ("Cherry", "چیری", False),
    ("Sana", "صناع", True),
    ("Tahir Sauda Makki", "طاہر سودا مکی", True),
    ("Tahir un Nisa", "طاہر النساء", True),
    ("Hasan Dost", "حسن دوست", False),
    ("Kumar K", "کمار کے", True),
    ("Kaaba", "کعبہ", False),
    ("Dirham", "درہم", False),
    ("Dirham USP", "درہم یو ایس پی", True),
    ("Fawad", "فواد", True),
    ("Fauj Bak", "فوج بیک", True),
    ("Fauj Solace", "فوج سولس", True),
    ("Deep Love", "DEEP LOVE", False),
    ("Defender", "ڈیفینڈر", True),
    ("Drill", "ڈریل", True),
    ("DY Code", "ڈی وائی کوڈ", True),
    ("Design Blue", "ڈیزائن بلیو", True),
    ("Dental Brunton", "ڈینٹل برنٹون", True),
    ("Dental Diesel", "ڈینٹل ڈیزل", True),
    ("DY Code", "ڈی وائی کوڈ", True),
    ("Rouge Talab", "روج طلاب", True),
    ("Raja Open", "راجہ اوپن", True),
    ("Riaz ul Jannah", "ریاض الجنہ", True),
    ("Rooh ul Malik", "روح الملک", True),
    ("Royal Rasasi", "رائٹل الرصاصی", True),
    ("Rasheed", "رشید", True),
    ("Royal Mirage", "رائٹل میرج", True),
    ("Raid Him", "رید ہم", True),
    ("Rasheda Rays", "راشیہ ریز", True),
    ("Romance Ramasi", "رومانس رما صی", True),
    ("Rumba Samee", "رمبا سمی", True),
    ("Riyal", "ریال", False),
    ("Romes", "رومس", True),
    ("Royal Eman", "رائٹل ایمان", True),
    ("Royal Oud", "رائٹل عود", False),
    ("Romance Trophy", "رومانس ٹرافی", True),
    ("Royal Musk", "رائٹل مسک", False),
    ("Right Disc", "رائٹ ڈس", True),
    ("Royal Blue", "رائٹل بلیو", False),
    ("Romance Super", "رومانس سپر", True),
    ("Room Room", "روم روم", True),
    ("Zaar Gold", "زار گولڈ", True),
    ("Zard K", "زرد کے", True),
    ("Zaryun", "زریون", True),
    ("Zarya", "زریا", True),
])

rows += names(7, [
    ("Safari", "سفاری", True),
    ("Silver Kurt", "سلور کرٹ", True),
    ("Sultan ul Khaleej", "سلطان الخلیج", False),
    ("Sultan Makkah", "سلطان مکہ", False),
    ("Sultan Tayyab", "سلطان طیب", True),
    ("Sultan Kashmir", "سلطان کشمیر", False),
    ("Sultan Arab", "سلطان عرب", False),
    ("Sultan Madina", "سلطان مدینہ", False),
    ("CK One", "سی کے ون", True),
    ("Sigdores", "سیگڈورس", True),
    ("Star", "سٹار", False),
    ("Sulaiman Oud", "سلیمان عود", False),
    ("Sulaiman Musk", "سلیمان مسک", False),
    ("Salma Musk", "سلیمی مسک", True),
    ("Samreen Al Arab", "سمرین العرب", True),
    ("Samreen", "سمرین", True),
    ("Sweet", "سوئٹ", False),
    ("Secret Lady", "سکرٹ لیڈی", True),
    ("Sawan Service", "سوان سروس", True),
    ("Shams Saudi", "شمس سعودی", True),
    ("Shams Dubai", "شمس دبی", True),
    ("Shameer K", "شمیر کے", True),
    ("Shama Azan", "شمع اذن", True),
    ("Fetish Blue", "فیتش بلیو", True),
    ("Venetian Mirage", "وینیشین میرج", True),
    ("Shama Zahri", "شامہ زہری", True),
    ("Shabab ul Muammar", "شباب المعمر", True),
    ("Shabab Mirage", "شباب میرج", True),
    ("Shabab Zahri", "شباب زہری", True),
    ("Shabab Al Fusion", "شباب الفیوژن", True),
    ("Sarah", "صرح", True),
    ("Sabara", "صبارا", True),
    ("Sandal India", "صندل انڈیا", True),
    ("Sandal Al Arab", "صندل العرب", True),
    ("Oud Al Barkah", "عود البرکہ", True),
    ("Oud Maujud", "عود موجود", True),
    ("Oud ul Zahoor", "عود الزہرہ", True),
    ("Oud Drum", "عود ڈرم", True),
    ("Oud G", "عود جی", True),
    ("Oud Seer", "عود سیر", True),
    ("Alisha Rose", "علیشاء روز", True),
    ("Alisha Gold", "علیشاء گولڈ", True),
    ("Oud Amman", "عود عمان", True),
    ("Oud Qadeem", "عود قدیم", False),
    ("Oud ul Naseem", "عود النسیم", True),
    ("Oud ul Lail", "عود اللیل", False),
    ("Oud Sabi", "عود صبی", True),
    ("Oud Maryam", "عود مریم", False),
])

rows += names(8, [
    ("Oud Tahn", "عود طن", True),
    ("Oud Hussain", "عود حسین", True),
    ("Oud Abraj", "عود ابراج", True),
    ("Attar K", "عطار کے", True),
    ("Amber Leather", "عنبر لیدر", True),
    ("Itr Kaaba", "عطر کعبہ", False),
    ("Arwah", "عروہ", True),
    ("Alaika Gold", "علیکہ گولڈ", True),
    ("Oud Ashabi", "عود اصحابی", True),
    ("Oud Misali", "عود مثالی", True),
    ("Oud Serum", "عود سیرم", True),
    ("Oud Hindi Aala", "عود ہندی اعلیٰ", True),
    ("Oud Al Afha", "عود الافحہ", True),
    ("Amber Ree Dahn", "عنبر ری دھن", True),
    ("Khushk Black", "خوشک بلیک", True),
    ("Musk", "مشک", False),
    ("Miss Way", "مس وے", True),
    ("Shez K Number", "شیز کے نمبر", True),
    ("Maran Height", "مارن ہائٹ", True),
    ("Mawan Makkah", "موان مکہ", True),
    ("Ferrari Black", "فراری بلیک", True),
    ("Mar Anwar", "مار انور", True),
    ("Faizan Madina", "فیضان مدینہ", True),
    ("Qibla tul Wafa", "قبلۃ الوفاء", True),
    ("Qaid", "قائد", True),
    ("Oud Qum", "عود قم", True),
    ("Coastal Lab", "کوسٹل لاب", True),
    ("Cartoon", "کراتون", True),
    ("Kasha Arab", "کشا عرب", True),
    ("Cool white cup", "کول وائٹ کپ", True),
    ("Force", "فورس", True),
    ("Light", "لائٹ", True),
    ("Cool Breeze", "کول بریز", True),
    ("Cool One", "کول ون", True),
    ("Caroline Arabia", "کیرولین عربیہ", True),
    ("Cool Sabr", "کول صبر", True),
    ("Capri", "کیپری", True),
    ("Cap Talab", "کیپ طلب", True),
    ("Crystal Boutique", "کرسٹل بوتیک", True),
    ("Crystal Zaryab", "کرسٹل زریاب", True),
])

# Musk on page 8 is listed with perfume names; keep as trade until owner marks bulk oil.
for item in rows:
    if item["page"] == 8 and item["nameUr"] == "مشک":
        item["note"] = "Plain musk name; confirm if bulk raw or packed"
        item["type"] = R
        item["segment"] = RAW
        item["unit"] = "tola"
    if item["page"] == 8 and item["nameUr"] == "کول وائٹ کپ":
        item["type"] = R
        item["segment"] = CAPS
        item["note"] = "Packing cup/cap; confirm"
    if item["page"] in (7, 8) and item["nameUr"] in {"عود قدیم", "عود اللیل", "عود ہندی اعلیٰ", "عود مثالی", "عود سیرم", "عود طن", "عود ابراج"}:
        item["note"] = "Oud name on the list; confirm if bulk raw or packed bottle"
        item["uncertain"] = True

rows += names(9, [
    ("Globe Night", "گلوب نائٹ", True),
    ("Gulab India", "گلاب انڈیا", True),
    ("Globe Oud", "گلوب عود", False),
    ("Globe Gulab", "گلوب گلاب", True),
    ("Globe Maloor", "گلوب ملور", True),
    ("Globe Koti", "گلوب کوٹی", True),
    ("Gulab Allah", "گلاب اللہ", True),
    ("Golden Oud", "گولڈن عود", False),
    ("Crush Mean", "کرش مین", True),
    ("Lucky Sunny", "لکی سنی", True),
    ("Lulu Off White", "لولو آف وائٹ", True),
    ("Legend White", "لیجنڈ وائٹ", True),
    ("Lomali", "لومالی", True),
    ("Lailat ul Khamees", "لیلۃ الخمیس", False),
    ("Laik", "لیک", True),
    ("Light Blue", "لائٹ بلیو", False),
    ("Lord France", "لارڈ فرانس", True),
    ("Lovely", "Lovely", False),
    ("Long", "لونگ", True),
    ("Musk Al Hamd", "مسک الحمد", False),
    ("Musk Asi", "مشک عاصی", True),
    ("Musk Al Ambari", "مسک العنبری", True),
    ("Musk Safaq", "مشک صفاق", True),
    ("Hamd Aski", "محم عسکی", True),
    ("Muhabbat", "محبت", False),
    ("Musk Rose", "مسک روز", False),
    ("Musk Al Madina", "مسک المدینہ", False),
    ("Melancy", "میلینسی", True),
    ("Jidora", "جیدورا", True),
    ("Motia Saudi", "موتیا سعودی", True),
    ("Mukhallat Shams", "مخلط شمس", True),
    ("Maqam Ibrahim", "مقام ابراہیم", False),
    ("Million Mark", "ملین مارک", True),
    ("Moreena", "مورینہ", True),
    ("Mashooq", "معشوق", False),
    ("Meka", "میکا", True),
    ("Musk Al Awali", "مسک العوالی", True),
    ("Musk Makkah", "مسک مکہ", False),
    ("Musk India", "مسک انڈیا", False),
    ("Hawa Dahn ul Oud", "ہوا دھن العود", True),
    ("Musk Amber Kashmiri", "مسک عنبر کشمیری", False),
    ("Musk Al Areesh Asli", "مسک العریش اصلی", True),
])

rows += names(10, [
    ("Meezan", "میزان", False),
    ("Musk Seeri", "مسک سیری", True),
    ("Mazaq Irfan", "مذاق عرفان", True),
    ("Mera", "میرا", True),
    ("Mak Seeri", "مک سیری", True),
    ("Heart Work", "بیت ورک", True),
    ("Right Flight", "رائٹ فلائٹ", True),
    ("Night Club", "نائٹ کلب", False),
    ("Noor Medium", "نور میڈیم", True),
    ("One Million", "ون ملین", True),
    ("White Musk", "وائٹ مسک", False),
    ("Wisal Gold", "وصال گولڈ", False),
    ("Wisal Oud", "وصال عود", False),
    ("One Man Show", "ون مین شو", True),
    ("Versace", "ورساچے", False),
    ("Versace Rose", "ورساچے روز", True),
    ("White Oud Aala", "وائٹ عود اعلیٰ", True),
    ("Oud White", "عود وائٹ", True),
    ("Amoomi Silver", "عمومی سلور", True),
    ("Amook Silver", "عموک سلور", True),
    ("Amook Gold", "عموک گولڈ", True),
    ("Amooko Loose", "عموکو لوس", True),
    ("Amooko Dahn Black", "عموکو دھن بلیک", True),
    ("Amooko Dahn Green", "عموکو دھن گرین", True),
    ("Asees Itr Rasasi", "اصیس عطر رصاصی", True),
    ("Jennifer", "جینیفر", True),
    ("Amardi Blue", "امردی بلو", True),
    ("Lody White", "لوڈی وائٹ", True),
    ("Lody Makki", "لوڈی مکی", True),
    ("1881", "1881", False),
    ("5911", "5911", False),
    ("X", "X", False),
    ("AM", "AM", False),
    ("Imperial Blue", "امپیریل بلیو", False),
    ("Office Fashion", "آفس فیشن", False),
    ("9PM", "9PM", False),
    ("Man", "مین", True),
    ("TK 4", "TK 4", False),
    ("Oud Noor", "OUD NOOR", False),
])

rows += [
    row(11, "Golden cap", "گولڈن کیپ", R, CAPS, "pcs", False, "Packing cap"),
    row(11, "White cap", "وائٹ کیپ", R, CAPS, "pcs", False, "Packing cap"),
    row(11, "Golden lid", "گولڈن ڈھکن", R, CAPS, "pcs", False, "Packing lid"),
    row(11, "White lid", "وائٹ ڈھکن", R, CAPS, "pcs", False, "Packing lid"),
    row(11, "Perfume bottle", "پرفیوم بوتل", R, RAW, "pcs", False, "Packing bottle"),
    row(11, "Plain carton", "کارٹن سادہ", R, RAW, "pcs", False, "Packing carton"),
    row(11, "Light blue carton", "کارٹن لائٹ بلیو", R, RAW, "pcs", False, "Packing carton"),
    row(11, "Light carton box", "کارٹن لائٹ ڈبی", R, RAW, "pcs", True, "Packing box"),
]

# Drop exact Urdu duplicates, keep first page occurrence.
seen = set()
unique = []
for item in rows:
    key = item["nameUr"]
    if key in seen:
        continue
    seen.add(key)
    unique.append(item)

out = Path(__file__).with_name("onboarding-catalog.json")
out.write_text(json.dumps(unique, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"wrote {len(unique)} rows")
from collections import Counter
print(Counter(r["type"] for r in unique))
