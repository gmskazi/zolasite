"""Makes the packet captures and certificates for the CCNA Cybersecurity labs, and static/js/soc-captures.js from them.

The captures are made here, byte by byte, so nothing in them comes from a real network. What tcpdump, tshark and
openssl say about them is real: this runs the real tools, and the simulated ones in the labs repeat their answers.

    python3 tools/captures.py make DIR       write the captures and certificates          (needs openssl)
    python3 tools/captures.py tcpdump DIR    ask tcpdump about every packet               (needs tcpdump)
    python3 tools/captures.py openssl DIR    ask openssl about every certificate          (needs openssl)
    python3 tools/captures.py pack DIR       ask tshark, and write static/js/soc-captures.js   (needs tshark)

tests/servers.test.js checks that every lab still works afterwards.
"""
import base64, datetime, ipaddress, json, os, pathlib, random, re, ssl, struct, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent.parent
UTC = datetime.timezone.utc
DAY = datetime.datetime(2027, 2, 8, 9, 0, tzinfo=UTC).timestamp()
NOW = int(DAY + 1800)  # what the labs think the time is

# ---------------------------------------------------------------- Building packets

rng = random.Random(20270208)


def checksum(data):
    data += b"\0" * (len(data) % 2)
    total = sum(struct.unpack("!%dH" % (len(data) // 2), data))
    while total >> 16:
        total = (total & 0xFFFF) + (total >> 16)
    return ~total & 0xFFFF


def mac(text):
    return bytes.fromhex(text.replace(":", ""))


class Host:
    def __init__(self, name, ip, address, ttl=64, ip6=None):
        self.name, self.ip, self.mac, self.ttl, self.ip6 = name, ip, address, ttl, ip6
        self.id = rng.randrange(1000, 60000)
        self.port = rng.randrange(49200, 60000)

    def next_port(self):
        self.port += rng.randrange(1, 4)
        return self.port


class Capture:
    """Packets as one computer's network card sees them. Anything outside the subnet has the router's MAC address."""

    def __init__(self, start, router, subnet):
        self.time, self.router, self.net = start, router, ipaddress.ip_network(subnet)
        self.packets = []

    def add(self, frame, wait=0.0004):
        self.time += wait * rng.uniform(0.85, 1.15)
        self.packets.append((self.time, frame))

    def at(self, seconds):
        self.time = seconds

    def side(self, host):
        return host if ipaddress.ip_address(host.ip) in self.net else self.router

    def ether(self, src, dst, kind, body):
        frame = mac(dst) + mac(src) + struct.pack("!H", kind) + body
        return frame + b"\0" * max(0, 60 - len(frame))

    def arp(self, op, sender, sender_mac, target, target_mac, wait=0.0004, to=None):
        body = struct.pack("!HHBBH", 1, 0x0800, 6, 4, op) + mac(sender_mac) + ipaddress.ip_address(sender).packed + mac(target_mac) + ipaddress.ip_address(target).packed
        self.add(self.ether(sender_mac, to or ("ff:ff:ff:ff:ff:ff" if op == 1 else target_mac), 0x0806, body), wait)

    def ip(self, src, dst, proto, body, wait=0.0004, ttl=None, df=True):
        away = self.side(src) is not src
        ttl = ttl or (src.ttl - (1 if away else 0) - (9 if away and src.ttl != 64 else 0))
        src.id = (src.id + 1) % 65536
        head = struct.pack("!BBHHHBBH4s4s", 0x45, 0, 20 + len(body), src.id, 0x4000 if df else 0, ttl, proto, 0, ipaddress.ip_address(src.ip).packed, ipaddress.ip_address(dst.ip).packed)
        head = head[:10] + struct.pack("!H", checksum(head)) + head[12:]
        self.add(self.ether(self.side(src).mac, self.side(dst).mac, 0x0800, head + body), wait)

    def ip6(self, src, dst, proto, body, wait=0.0004, hops=64):
        head = struct.pack("!IHBB16s16s", 0x60000000, len(body), proto, hops, ipaddress.ip_address(src.ip6).packed, ipaddress.ip_address(dst.ip6).packed)
        self.add(self.ether(self.side(src).mac, self.side(dst).mac, 0x86DD, head + body), wait)

    def pseudo(self, src, dst, proto, body):
        return ipaddress.ip_address(src.ip).packed + ipaddress.ip_address(dst.ip).packed + struct.pack("!BBH", 0, proto, len(body)) + body

    def udp(self, src, sport, dst, dport, data, wait=0.0004):
        body = struct.pack("!HHHH", sport, dport, 8 + len(data), 0) + data
        body = body[:6] + struct.pack("!H", checksum(self.pseudo(src, dst, 17, body)) or 0xFFFF) + body[8:]
        self.ip(src, dst, 17, body, wait)

    def segment(self, src, sport, dst, dport, flags, seq, ack, data=b"", options=b"", window=502, wait=0.0004, ttl=None):
        bits = sum({"F": 1, "S": 2, "R": 4, "P": 8, "A": 16}[one] for one in flags)
        body = struct.pack("!HHIIBBHHH", sport, dport, seq & 0xFFFFFFFF, ack & 0xFFFFFFFF, (5 + len(options) // 4) << 4, bits, window, 0, 0) + options + data
        body = body[:16] + struct.pack("!H", checksum(self.pseudo(src, dst, 6, body))) + body[18:]
        self.ip(src, dst, 6, body, wait, ttl)

    def icmp(self, src, dst, kind, code, rest, wait=0.0004):
        body = struct.pack("!BBH", kind, code, 0) + rest
        body = body[:2] + struct.pack("!H", checksum(body)) + body[4:]
        self.ip(src, dst, 1, body, wait, df=kind in (0, 8))

    def ping(self, src, dst, count, delay=0.0007):
        number = rng.randrange(1, 60000)
        for n in range(1, count + 1):
            rest = struct.pack("!HH", number, n) + bytes(range(16, 72))
            self.icmp(src, dst, 8, 0, rest, 1.0 if n > 1 else 0.3)
            self.icmp(dst, src, 0, 0, rest, delay)

    def ping6(self, src, dst):
        rest = struct.pack("!HH", 7, 1) + bytes(range(16, 72))
        for kind, a, b, wait in ((128, src, dst, 0.4), (129, dst, src, 0.0008)):
            body = struct.pack("!BBH", kind, 0, 0) + rest
            fake = ipaddress.ip_address(a.ip6).packed + ipaddress.ip_address(b.ip6).packed + struct.pack("!II", len(body), 58) + body
            self.ip6(a, b, 58, body[:2] + struct.pack("!H", checksum(fake)) + body[4:], wait, 64 if a is src else 63)

    def dns(self, client, server, name, answers, kind="A", delay=0.0011):
        """`answers` is a list of addresses or texts, or None for a name that isn't there."""
        number, port = rng.randrange(65536), client.next_port()
        code = {"A": 1, "TXT": 16, "AAAA": 28, "MX": 15}[kind]
        question = b"".join(bytes([len(part)]) + part.encode() for part in name.split(".")) + b"\0" + struct.pack("!HH", code, 1)
        self.udp(client, port, server, 53, struct.pack("!HHHHHH", number, 0x0100, 1, 0, 0, 0) + question, 0.2)
        records = b""
        for one in answers or []:
            data = ipaddress.ip_address(one).packed if kind in ("A", "AAAA") else bytes([len(one)]) + one.encode()
            records += b"\xc0\x0c" + struct.pack("!HHIH", code, 1, 300, len(data)) + data
        self.udp(server, 53, client, port, struct.pack("!HHHHHH", number, 0x8180 if answers is not None else 0x8183, 1, len(answers or []), 0, 0) + question + records, delay)


class Tcp:
    """One TCP connection, with real sequence numbers."""

    def __init__(self, cap, client, server, port, delay=0.0008, wait=0.02):
        self.cap, self.c, self.s, self.dport, self.sport, self.delay = cap, client, server, port, client.next_port(), delay
        self.cseq, self.sseq = rng.randrange(2**32), rng.randrange(2**32)
        syn = b"\x02\x04\x05\xb4\x01\x01\x04\x02\x01\x03\x03\x07"
        cap.segment(client, self.sport, server, port, "S", self.cseq, 0, options=syn, window=64240, wait=wait)
        cap.segment(server, port, client, self.sport, "SA", self.sseq, self.cseq + 1, options=syn, window=65160, wait=delay)
        self.cseq, self.sseq = self.cseq + 1, self.sseq + 1
        cap.segment(client, self.sport, server, port, "A", self.cseq, self.sseq)

    def send(self, data, wait=0.0005):
        """From the client. The server says it has arrived."""
        parts = [data[i : i + 1460] for i in range(0, len(data), 1460)]
        for i, part in enumerate(parts):
            self.cap.segment(self.c, self.sport, self.s, self.dport, "PA" if i == len(parts) - 1 else "A", self.cseq, self.sseq, part, wait=wait if i == 0 else 0.0001)
            self.cseq += len(part)
            if i % 2 or i == len(parts) - 1:
                self.cap.segment(self.s, self.dport, self.c, self.sport, "A", self.sseq, self.cseq, window=501, wait=self.delay)

    def reply(self, data, wait=0.004):
        parts = [data[i : i + 1460] for i in range(0, len(data), 1460)]
        for i, part in enumerate(parts):
            self.cap.segment(self.s, self.dport, self.c, self.sport, "PA" if i == len(parts) - 1 else "A", self.sseq, self.cseq, part, window=501, wait=wait if i == 0 else 0.0002)
            self.sseq += len(part)
            if i % 2 or i == len(parts) - 1:
                self.cap.segment(self.c, self.sport, self.s, self.dport, "A", self.cseq, self.sseq, window=501, wait=0.0001)

    def close(self, wait=0.002):
        self.cap.segment(self.c, self.sport, self.s, self.dport, "FA", self.cseq, self.sseq, wait=wait)
        self.cap.segment(self.s, self.dport, self.c, self.sport, "FA", self.sseq, self.cseq + 1, window=501, wait=self.delay)
        self.cap.segment(self.c, self.sport, self.s, self.dport, "A", self.cseq + 1, self.sseq + 1)


def http(first, headers, body=b""):
    return (first + "\r\n" + "".join(f"{name}: {value}\r\n" for name, value in headers) + "\r\n").encode() + body


# ---------------------------------------------------------------- The network in the captures

ROUTER = Host("gateway", "10.20.30.1", "02:00:0a:14:1e:01")
PC = Host("pc15", "10.20.30.15", "02:00:0a:14:1e:0f", ip6="2001:db8:20:30::15")
VISITOR = Host("visitor", "10.20.30.99", "02:00:0a:14:1e:63")
WEB = Host("www", "10.20.40.80", "02:00:0a:14:28:50", ip6="2001:db8:20:40::80")
DNS = Host("dns", "10.20.40.53", "02:00:0a:14:28:35")
MAIL = Host("mail", "10.20.40.25", "02:00:0a:14:28:19")
PHOTOS = Host("photos", "203.0.113.66", "02:00:00:00:00:01", ttl=64)
CONTROL = Host("control", "198.51.100.23", "02:00:00:00:00:02", ttl=128)
FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"


def tls(folder):
    """A real TLS 1.3 handshake and one request, made in memory. Gives (who, bytes) in order."""
    server = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    server.load_cert_chain(folder / "www.crt", folder / "www.key")
    server.num_tickets = 0
    client = ssl.create_default_context(cafile=folder / "ca.crt")
    client.verify_flags |= 0x200000  # don't check the dates: the labs are in 2027
    a_in, a_out, b_in, b_out = (ssl.MemoryBIO() for _ in range(4))
    a, b = client.wrap_bio(a_in, a_out, server_hostname="www.lab.example.com"), server.wrap_bio(b_in, b_out, server_side=True)
    talk, done = [], {"a": False, "b": False}

    def step(name, fn):
        try:
            fn()
            done[name] = True
        except ssl.SSLWantReadError:
            pass

    def move():
        for who, out, into in (("client", a_out, b_in), ("server", b_out, a_in)):
            data = out.read()
            if data:
                talk.append((who, data))
                into.write(data)

    while not all(done.values()):
        step("a", a.do_handshake)
        move()
        step("b", b.do_handshake)
        move()
    a.write(http("GET /payroll HTTP/1.1", [("Host", "www.lab.example.com")]))
    move()
    b.write(http("HTTP/1.1 200 OK", [("Content-Type", "text/html"), ("Content-Length", "19")], b"<h1>Payroll</h1>\r\n\n"))
    move()
    return talk


def morning(folder):
    cap = Capture(DAY + 12.4, ROUTER, "10.20.30.0/24")
    zero = "00:00:00:00:00:00"
    cap.arp(1, PC.ip, PC.mac, ROUTER.ip, zero)
    cap.arp(2, ROUTER.ip, ROUTER.mac, PC.ip, PC.mac)
    cap.dns(PC, DNS, "www.lab.example.com", [WEB.ip])
    web = Tcp(cap, PC, WEB, 80)
    web.send(http("GET /news.html HTTP/1.1", [("Host", "www.lab.example.com"), ("User-Agent", FIREFOX), ("Accept", "text/html")]))
    page = b"<html><h1>Staff news</h1><p>The canteen opens at noon.</p></html>\n"
    web.reply(http("HTTP/1.1 200 OK", [("Date", "Mon, 08 Feb 2027 09:00:12 GMT"), ("Server", "Apache/2.4.63 (CentOS Stream)"), ("Content-Length", len(page)), ("Content-Type", "text/html; charset=UTF-8")], page))
    web.close()
    cap.ping(PC, WEB, 2)
    cap.ping6(PC, WEB)
    # A question to a UDP port that nothing listens on.
    cap.udp(PC, PC.next_port(), WEB, 1514, b"<14>pc15 backup finished", 0.5)
    lost = cap.packets[-1][1][14 : 14 + 28 + 24]
    cap.icmp(WEB, PC, 3, 3, b"\0\0\0\0" + lost, 0.0008)
    # HTTPS
    cap.dns(PC, DNS, "www.lab.example.com", [WEB.ip])
    secure = Tcp(cap, PC, WEB, 443)
    for who, data in tls(folder):
        (secure.send if who == "client" else secure.reply)(data, 0.002)
    secure.close()
    # An email that isn't from who it says
    cap.at(DAY + 95.1)
    cap.dns(PC, DNS, "mail.lab.example.com", [MAIL.ip])
    mail = Tcp(cap, PC, MAIL, 25)
    mail.reply(b"220 mail.lab.example.com ESMTP Postfix\r\n")
    for said, answer in (
        ("EHLO pc15.lab.example.com", "250-mail.lab.example.com\r\n250-SIZE 10240000\r\n250 8BITMIME"),
        ("MAIL FROM:<promo@prize-draw.example>", "250 2.1.0 Ok"),
        ("RCPT TO:<kim@lab.example.com>", "250 2.1.5 Ok"),
        ("DATA", "354 End data with <CR><LF>.<CR><LF>"),
    ):
        mail.send(said.encode() + b"\r\n")
        mail.reply(answer.encode() + b"\r\n")
    letter = ["From: IT Support <support@lab.example.com>", "To: kim@lab.example.com", "Reply-To: promo@prize-draw.example", "Subject: Your password ends today", "Date: Mon, 08 Feb 2027 09:01:35 +0000", "", "Sign in at http://203.0.113.66/login to keep your account.", ".", ""]
    mail.send("\r\n".join(letter).encode())
    mail.reply(b"250 2.0.0 Ok: queued as 4C1D22A07F\r\n")
    mail.send(b"QUIT\r\n")
    mail.reply(b"221 2.0.0 Bye\r\n")
    mail.close()
    # Someone looks for open ports
    cap.at(DAY + 140.7)
    sport = 41873
    for port in (21, 22, 23, 25, 80, 443, 3389, 8080):
        seq, window = rng.randrange(2**32), 1024
        cap.segment(VISITOR, sport, WEB, port, "S", seq, 0, options=b"\x02\x04\x05\xb4", window=window, wait=0.0002, ttl=52)
        if port in (22, 80, 443):
            back = rng.randrange(2**32)
            cap.segment(WEB, port, VISITOR, sport, "SA", back, seq + 1, options=b"\x02\x04\x05\xb4", window=64240, wait=0.0007)
            cap.segment(VISITOR, sport, WEB, port, "R", seq + 1, 0, window=0, ttl=52)
        else:
            cap.segment(WEB, port, VISITOR, sport, "RA", 0, seq + 1, window=0, wait=0.0007)
    # The visitor says that it's the gateway
    cap.at(DAY + 171.3)
    for _ in range(3):
        cap.arp(2, ROUTER.ip, VISITOR.mac, PC.ip, PC.mac, 2.0)
    return cap.packets


SAMPLE = (
    b"MZ\x90\x00\x03\x00\x00\x00This is a harmless practice file from the NakaTechLabs CCNA Cybersecurity labs. It starts with the two letters\n"
    b"that a Windows program starts with, and it isn't one. There is nothing in it to run.\n"
    + b"".join(b"Line %03d of the padding that makes this file big enough to need more than one packet.\n" % n for n in range(1, 41))
)


def incident():
    cap = Capture(DAY + 600.2, ROUTER, "10.20.30.0/24")
    cap.dns(PC, DNS, "www.lab.example.com", [WEB.ip])
    web = Tcp(cap, PC, WEB, 80)
    web.send(http("GET /timesheet HTTP/1.1", [("Host", "www.lab.example.com"), ("User-Agent", FIREFOX)]))
    page = b"<h1>Timesheet</h1>" + b"<p>Mon 7.5</p>" * 60
    web.reply(http("HTTP/1.1 200 OK", [("Server", "Apache/2.4.63 (CentOS Stream)"), ("Content-Length", len(page)), ("Content-Type", "text/html")], page))
    web.close()
    cap.at(DAY + 641.9)
    cap.dns(PC, DNS, "cdn.holiday-photos.example", [PHOTOS.ip], delay=0.031)
    get = Tcp(cap, PC, PHOTOS, 80, delay=0.034)
    get.send(http("GET /img/beach.jpg HTTP/1.1", [("Host", "cdn.holiday-photos.example"), ("User-Agent", FIREFOX), ("Referer", "http://cdn.holiday-photos.example/")]), 0.001)
    get.reply(http("HTTP/1.1 200 OK", [("Server", "nginx"), ("Content-Length", len(SAMPLE)), ("Content-Type", "image/jpeg")], SAMPLE), 0.012)
    get.close()
    # Every minute, the same small request
    begin = DAY + 660.0
    for n in range(6):
        cap.at(begin + 60 * n)
        if n == 0:
            cap.dns(PC, DNS, "sync.time-check.example", [CONTROL.ip], delay=0.028)
        beat = Tcp(cap, PC, CONTROL, 8080, delay=0.046)
        beat.send(http("GET /ping?id=pc15 HTTP/1.1", [("Host", "sync.time-check.example:8080"), ("User-Agent", "updater/1.0")]), 0.001)
        order = b"upload\n" if n == 4 else b"wait\n"
        beat.reply(http("HTTP/1.1 200 OK", [("Content-Length", len(order)), ("Content-Type", "text/plain")], order), 0.003)
        beat.close()
        if n == 4:
            cap.at(begin + 60 * n + 7)
            out = Tcp(cap, PC, CONTROL, 8080, delay=0.046)
            stolen = b"name,salary,bank account\n" + b"".join(b"Person %02d,%d,000-000 0000%04d\n" % (i, 61000 + 850 * i, i) for i in range(1, 900))
            out.send(http("POST /upload HTTP/1.1", [("Host", "sync.time-check.example:8080"), ("User-Agent", "updater/1.0"), ("Content-Type", "text/csv"), ("Content-Length", len(stolen))], stolen), 0.001)
            out.reply(http("HTTP/1.1 200 OK", [("Content-Length", 3), ("Content-Type", "text/plain")], b"ok\n"), 0.004)
            out.close()
    return cap.packets


def pcap(packets):
    out = struct.pack("<IHHiIII", 0xA1B2C3D4, 2, 4, 0, 0, 262144, 1)
    for when, frame in packets:
        micros = round(when * 1e6)
        out += struct.pack("<IIII", micros // 10**6, micros % 10**6, len(frame), len(frame)) + frame
    return out


# ---------------------------------------------------------------- Certificates

def run(*command, text=None, cwd=None, ok=True):
    # As bytes, because reading it as text would lose the \r at the end of each line of HTTP.
    done = subprocess.run(command, input=None if text is None else text.encode(), capture_output=True, cwd=cwd, env={**os.environ, "TZ": "UTC", "LC_ALL": "C.UTF-8", "WIRESHARK_CONFIG_DIR": "/nonexistent"})
    done.stdout, done.stderr = done.stdout.decode(), done.stderr.decode()
    if ok and done.returncode:
        sys.exit(" ".join(command) + "\n" + done.stderr)
    return done


# name: subject, other names, starts, ends, signed by the lab's CA or by itself
CERTIFICATES = {
    "www": ("/C=AU/O=Lab Example/CN=www.lab.example.com", "DNS:www.lab.example.com,DNS:lab.example.com", "20261201000000Z", "20271201000000Z", True),
    "old": ("/C=AU/O=Lab Example/CN=old.lab.example.com", "DNS:old.lab.example.com", "20260101000000Z", "20270101000000Z", True),
    "shop": ("/CN=shop.lab.example.com", "DNS:shop.lab.example.com", "20270110000000Z", "20370107000000Z", False),
}


def certificates(folder):
    run("openssl", "ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", "ca.key", cwd=folder)
    run("openssl", "req", "-x509", "-new", "-key", "ca.key", "-sha256", "-subj", "/C=AU/O=Lab Example/CN=Lab Example Root CA", "-addext", "keyUsage=critical,keyCertSign,cRLSign", "-not_before", "20260101000000Z", "-not_after", "20360101000000Z", "-out", "ca.crt", cwd=folder)
    for name, (subject, others, begins, ends, signed) in CERTIFICATES.items():
        run("openssl", "genrsa", "-out", name + ".key", "2048", cwd=folder)
        (folder / "ext").write_text(f"subjectAltName={others}\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n")
        run("openssl", "req", "-new", "-key", name + ".key", "-subj", subject, "-out", name + ".csr", cwd=folder)
        by = ["-CA", "ca.crt", "-CAkey", "ca.key"] if signed else ["-key", name + ".key"]
        run("openssl", "x509", "-req", "-in", name + ".csr", *by, "-sha256", "-not_before", begins, "-not_after", ends, "-extfile", "ext", "-out", name + ".crt", cwd=folder)


# ---------------------------------------------------------------- Asking the real tools

def ask_tcpdump(folder):
    answers = {}
    for path in sorted(folder.glob("*.pcap")):
        def lines(*options):
            text = run("tcpdump", "-r", path.name, *options, cwd=folder).stdout
            # A line that starts with a tab or a space belongs to the packet above it.
            packets = []
            for line in text.splitlines():
                if line[:1] in "\t ":
                    packets[-1] += "\n" + line
                else:
                    packets.append(line)
            return packets
        answers[path.stem] = {"plain": lines("-t"), "numbers": lines("-t", "-nn"), "more": lines("-t", "-nn", "-v"), "link": lines("-t", "-nn", "-e")}
        head = run("tcpdump", "-r", path.name, "-c", "1", cwd=folder).stderr.splitlines()[0]
        answers[path.stem]["head"] = head
    answers["version"] = run("tcpdump", "--version", ok=False)
    answers["version"] = (answers["version"].stdout or answers["version"].stderr).splitlines()
    (folder / "tcpdump.json").write_text(json.dumps(answers))


SHOWS = ["-text", "-subject", "-issuer", "-dates", "-startdate", "-enddate", "-serial", "-fingerprint", "-fingerprint -sha256", "-ext subjectAltName", "-pubkey"]


def ask_openssl(folder):
    answers = {"certificates": {}, "sites": {}, "version": run("openssl", "version").stdout}
    for name in ["ca", *CERTIFICATES]:
        shows = {one: run("openssl", "x509", "-in", name + ".crt", "-noout", *one.split(), cwd=folder).stdout for one in SHOWS}
        checks = {}
        for how, extra in (("ca", ["-CAfile", "ca.crt"]), ("", [])):
            done = run("openssl", "verify", "-attime", str(NOW), *extra, name + ".crt", cwd=folder, ok=False)
            checks[how] = [done.returncode, done.stdout, done.stderr]
        answers["certificates"][name] = {"pem": (folder / (name + ".crt")).read_text(), "shows": shows, "verify": checks}
    for port, (name, extra) in enumerate({"www": [], "old": [], "shop": ["-tls1_2"]}.items(), 44330):
        server = subprocess.Popen(["openssl", "s_server", "-accept", str(port), "-cert", name + ".crt", "-key", name + ".key", "-www", *extra], cwd=folder, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            host = name + ".lab.example.com"
            for how, options in (("ca", ["-CAfile", "ca.crt"]), ("", ["-CAfile", "/dev/null"])):
                for _ in range(40):
                    done = run("openssl", "s_client", "-connect", f"127.0.0.1:{port}", "-servername", host, "-attime", str(NOW), *options, text="", cwd=folder, ok=False)
                    if "CONNECTED" in done.stdout:
                        break
                    subprocess.run(["sleep", "0.1"])
                brief = run("openssl", "s_client", "-brief", "-connect", f"127.0.0.1:{port}", "-servername", host, "-attime", str(NOW), *options, text="", cwd=folder, ok=False)
                answers["sites"].setdefault(host, {})[how] = {"out": done.stdout, "err": done.stderr, "brief": brief.stderr + brief.stdout}
        finally:
            server.terminate()
    (folder / "openssl.json").write_text(json.dumps(answers))


FIELDS = """frame.number frame.time_relative frame.time_epoch frame.len frame.protocols eth.src eth.dst eth.type eth.addr arp.opcode arp.src.hw_mac arp.src.proto_ipv4 arp.dst.hw_mac arp.dst.proto_ipv4
ip.src ip.dst ip.addr ip.ttl ip.len ip.id ip.proto ip.flags.df ip.version ipv6.src ipv6.dst ipv6.addr ipv6.hlim ipv6.nxt icmp.type icmp.code icmpv6.type
tcp.srcport tcp.dstport tcp.port tcp.flags tcp.flags.syn tcp.flags.ack tcp.flags.reset tcp.flags.fin tcp.flags.push tcp.seq tcp.ack tcp.len tcp.stream tcp.window_size_value tcp.payload
udp.srcport udp.dstport udp.port udp.length udp.stream dns.qry.name dns.qry.type dns.a dns.resp.name dns.flags.response dns.flags.rcode dns.count.answers dns.id
http.request http.response http.request.method http.request.uri http.request.full_uri http.request.version http.host http.user_agent http.referer http.response.code http.response.phrase http.content_type http.content_length http.server http.file_data
tls.record.version tls.handshake.type tls.handshake.version tls.handshake.extensions_server_name tls.handshake.ciphersuite tls.handshake.extensions.supported_version
smtp.req.command smtp.req.parameter smtp.response.code imf.from imf.to imf.subject imf.reply_to""".split()
# The columns that Wireshark 4 shows, which is what Red Hat Enterprise Linux 10 has. Version 5 added one.
COLUMNS = 'gui.column.format:"No.","%m","Time","%t","Source","%s","Destination","%d","Protocol","%p","Length","%L","Info","%i"'
WITH_DETAIL = ["morning"]  # the captures that tshark -V works on. It's most of the file's size.
STATS = ["conv,ip", "conv,tcp", "conv,udp", "conv,eth", "endpoints,ip", "endpoints,tcp", "io,phs", "http,tree", "http_req,tree", "io,stat,60"]


def ask_tshark(folder, path):
    def tshark(*options):
        return run("tshark", "-o", COLUMNS, "-r", path.name, *options, cwd=folder).stdout
    rows = tshark("-T", "fields", "-E", "separator=\x1f", "-E", "aggregator=\x1e", *sum((["-e", one] for one in FIELDS), [])).rstrip("\n").split("\n")  # not splitlines: \x1e would end a line
    packets = []
    lines, names = tshark("-n").rstrip("\n").split("\n"), tshark().rstrip("\n").split("\n")
    for row, line, named in zip(rows, lines, names, strict=True):
        # Only what's there. The numbers that JavaScript can work out from the bytes stay out.
        fields = {name: value.split("\x1e") for name, value in zip(FIELDS, row.split("\x1f"), strict=True) if value}
        for big in ("tcp.payload", "http.file_data"):
            if big in fields:
                fields[big] = [True]
        packets.append({"line": line, **({"named": named} if named != line else {}), "protocols": sorted(protocols(fields)), "fields": fields})
    streams = 1 + max(int(one["fields"]["tcp.stream"][0]) for one in packets if "tcp.stream" in one["fields"])
    stats = {one: tshark("-q", "-z", one) for one in STATS}
    follow = [tshark("-q", "-z", f"follow,tcp,ascii,{n}") for n in range(streams)]
    # A new folder each time, because tshark never writes over a file: it adds a number to the name.
    with tempfile.TemporaryDirectory(dir=folder) as out:
        listing = tshark("-q", "--export-objects", "http," + pathlib.Path(out).name)
        objects = {one.name: base64.b64encode(one.read_bytes()).decode() for one in sorted(pathlib.Path(out).iterdir())}
    detail = [text for text in re.split(r"\n\n(?=Frame \d+: )", tshark("-V"))]
    assert len(detail) == len(packets)
    return {"packets": packets, "stats": stats, "follow": follow, "objects": objects, "listing": listing}, detail


def protocols(fields):
    return {one for chain in fields["frame.protocols"] for one in chain.split(":")} | {"frame"}


def pack(folder):
    dumped, asked = json.loads((folder / "tcpdump.json").read_text()), json.loads((folder / "openssl.json").read_text())
    out = {"now": NOW, "files": {}, "tcpdump": dumped["version"], "tshark": run("tshark", "--version").stdout.splitlines()[0], "openssl": asked}
    for path in sorted(folder.glob("*.pcap")):
        answers, detail = ask_tshark(folder, path)
        shown = dumped[path.stem]
        for i, packet in enumerate(answers["packets"]):
            packet["dump"] = [shown["plain"][i], shown["numbers"][i], shown["more"][i], shown["link"][i]]
            if path.stem in WITH_DETAIL:
                # How long ago the last packet was shown depends on the filter, so that line is left out.
                packet["detail"] = re.sub(r"\n    \[Time delta from previous displayed frame: .*\]", "", detail[i].rstrip("\n"))
        answers["head"] = shown["head"]
        answers["bytes"] = base64.b64encode(path.read_bytes()).decode()
        out["files"][path.name] = answers
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    target = HERE / "static/js/soc-captures.js"
    target.write_text("// Made by tools/captures.py. Change that, not this. It holds the practice captures and certificates, and what the\n// real tcpdump, tshark and openssl print for them.\nglobalThis.RHEL.captures = " + text.replace("</", "<\\/") + ";\n")
    print({name: len(one["packets"]) for name, one in out["files"].items()}, target.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    step, folder = sys.argv[1], pathlib.Path(sys.argv[2])
    folder.mkdir(parents=True, exist_ok=True)
    if step == "make":
        certificates(folder)
        (folder / "morning.pcap").write_bytes(pcap(morning(folder)))
        (folder / "incident.pcap").write_bytes(pcap(incident()))
    elif step == "tcpdump":
        ask_tcpdump(folder)
    elif step == "openssl":
        ask_openssl(folder)
    elif step == "pack":
        pack(folder)
