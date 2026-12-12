if cookies_txt:
        cookie_map = {}
        skip_names = {"YSC", "VISITOR_INFO1_LIVE", "VISITOR_PRIVACY_METADATA"}
        for raw in cookies_txt.replace("\r\n", "\n").splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split("\t") if "\t" in line else line.split()
            if len(parts) >= 7 and parts[5] not in skip_names:
                key = (parts[0], parts[2], parts[5])
                cookie_map[key] = "\t".join(parts[:6] + [" ".join(parts[6:])])
        lines = ["# Netscape HTTP Cookie File", *cookie_map.values()]
        cookie_count = len(cookie_map)

        digest = hashlib.sha256(cookies_txt.encode("utf-8")).hexdigest()[:12]
        cookies_path = f"/tmp/yt_cookies_{digest}.txt"
        if not os.path.exists(cookies_path):
            with open(cookies_path, "w", encoding="utf-8") as cf:
                cf.write("\n".join(lines) + "\n")

        extra = [
            "--cookies",
            cookies_path,
            "--extractor-args",
            "youtube:player_client=tv_simply,web_safari,web",
        ]
        user_agent = os.environ.get("YT_USER_AGENT", "").strip()
        if user_agent:
            extra += ["--user-agent", user_agent]
    else:
        extra = [
            "--extractor-args",
            "youtube:player_client=tv_simply,android_vr,web_safari,web",
        ]
