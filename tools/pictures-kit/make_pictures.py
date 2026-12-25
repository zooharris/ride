#!/usr/bin/env python3
"""
Antogo pictures: one command that sends every prompt and pose guide to OpenAI's picture service and saves the results.

  python3 make_pictures.py                      do the next step (it says what, and what it should cost, and waits for "yes")
  python3 make_pictures.py practice             the same, free of charge: nothing is sent, the pose guides stand in for the results
  python3 make_pictures.py status               what is made, accepted and still to do
  python3 make_pictures.py accept NAME ...      accept pictures (or: accept all)
  python3 make_pictures.py redo NAME "what is wrong"   make one picture again, telling the service what to correct

It never prints or stores the key, and it never replaces a picture that exists.
"""
import base64, csv, datetime, json, os, shutil, subprocess, sys, tempfile, time

# ── SETTINGS ─────────────────────────────────────────────────────────────────────────────────────────────────────
# Checked in OpenAI's own documentation on 25 December 2026, except where a line says "not confirmed".
MODEL = "gpt-image-2.6-sunburst"      # OpenAI's model for detail and precise edits. The faster one: gpt-image-2.6-flare
QUALITY = "high"                      # low, medium, high, xhigh or max
SHEET_QUALITY = "max"                 # the two character sheets, which every other picture follows
SHEET_CHOICES = 3                     # how many versions of each character sheet to make, to choose from
API_ADDRESS = "https://api.openai.com/v1/images/edits"
DOLLARS_PER_MILLION_PICTURE_TOKENS_OUT = 30.0
DOLLARS_PER_MILLION_PICTURE_TOKENS_IN = 8.0
DOLLARS_PER_MILLION_TEXT_TOKENS_IN = 5.0
# Dollars for one finished 1024 x 1024 picture. Read from OpenAI's calculator by others; not confirmed by me except "low".
DOLLARS_PER_PICTURE = {"low": 0.025, "medium": 0.044, "high": 0.053, "xhigh": 0.094, "max": 0.211}
DOLLARS_PER_ATTACHED_PICTURE = 0.011  # not confirmed: one user's measurement of the model before this one
STOP_AND_ASK_AT = 1.5                 # ask again if the real cost passes this many times the estimate
SECONDS_TO_WAIT = 420                 # OpenAI says a complex picture can take up to 2 minutes
KEYCHAIN_NAME = "antogo-pictures-openai"
# ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

HERE = os.path.dirname(os.path.abspath(__file__))
PNG = b"\x89PNG\r\n\x1a\n"


class Stop(Exception):
    """Something the person has to put right. The message is in plain words."""


def path(*p):
    return os.path.join(HERE, *p)


def manifest():
    with open(path("manifest.json"), encoding="utf-8") as f:
        return json.load(f)


class Places:
    """Where pictures are kept. A practice run has folders of its own, so that it never mixes with real pictures."""

    def __init__(self, practice):
        base = path("practice") if practice else HERE
        self.returned, self.accepted, self.rejected = (os.path.join(base, d) for d in ("returned", "accepted", "rejected"))
        self.log, self.notes = os.path.join(base, "log.csv"), os.path.join(base, "corrections.json")
        for d in (self.returned, self.accepted, self.rejected):
            os.makedirs(d, exist_ok=True)

    def attached(self, name):
        """The file to attach: from this run's accepted folder, or from the kit."""
        return os.path.join(self.accepted, name.split("/", 1)[1]) if name.startswith("accepted/") else path(*name.split("/"))

    def corrections(self):
        try:
            with open(self.notes, encoding="utf-8") as f:
                return json.load(f)
        except FileNotFoundError:
            return {}


def has(folder, name):
    return os.path.exists(os.path.join(folder, name + ".png"))


def save_new(folder, name, data):
    """Writes a picture under a name that is not taken. An existing file is never replaced."""
    target = os.path.join(folder, name + ".png")
    part = target + ".part"
    with open(part, "wb") as f:
        f.write(data)
    try:
        os.link(part, target)  # fails if the name is taken
    except FileExistsError:
        raise Stop("%s.png already exists. I did not replace it." % name)
    finally:
        os.remove(part)
    return target


def move_new(source, folder, name):
    target = os.path.join(folder, name + ".png")
    if os.path.exists(target):
        raise Stop("%s.png is already in the folder %s. I did not replace it." % (name, os.path.basename(folder)))
    shutil.move(source, target)
    return target


def write_log(places, row):
    new = not os.path.exists(places.log)
    with open(places.log, "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["when", "picture", "result", "seconds", "dollars", "note"])
        w.writerow([datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")] + row)


def find_key():
    key = os.environ.get("OPENAI_API_KEY", "").strip()
    if not key and shutil.which("security"):
        r = subprocess.run(["security", "find-generic-password", "-s", KEYCHAIN_NAME, "-w"], capture_output=True, text=True)
        key = r.stdout.strip() if r.returncode == 0 else ""
    if not key:
        raise Stop("I could not find your OpenAI key. Follow the step \"Store the key\" in START-HERE.md, then run this again.")
    if any(c in key for c in "\"\\\r\n "):
        raise Stop("The stored key has a space or a quotation mark in it, so it was not copied correctly. Store it again (START-HERE.md).")
    return key


def request_body(job, places, background):
    prompt = job["prompt"].replace("{BACKGROUND}", background)
    fix = places.corrections().get(job["base"])
    if fix:
        prompt += "\n\nCORRECTION: an earlier try was refused because of this. Make sure it is right this time: " + " ".join(fix)
    images = []
    for name in job["attach"]:
        with open(places.attached(name), "rb") as f:
            images.append({"image_url": "data:image/png;base64," + base64.b64encode(f.read()).decode()})
    return {
        "model": MODEL, "prompt": prompt, "images": images, "n": 1, "size": job["size"], "output_format": "png",
        "quality": SHEET_QUALITY if job["kind"] == "sheet" else QUALITY,
        "background": "opaque" if job["kind"] == "sheet" else "transparent",
    }


def address():
    """OpenAI's address. A test may point it at this same computer, and nowhere else."""
    other = os.environ.get("ANTOGO_PICTURES_TEST_ADDRESS", "")
    return other if other.startswith("http://127.0.0.1:") else API_ADDRESS


def send(body, key):
    """One request, through the Mac's own curl. The key goes to it privately, so that it is not in the list of running programs."""
    with tempfile.TemporaryDirectory() as tmp:
        asked, got = os.path.join(tmp, "ask.json"), os.path.join(tmp, "answer.json")
        with open(asked, "w", encoding="utf-8") as f:
            json.dump(body, f)
        r = subprocess.run(
            ["curl", "-sS", "--max-time", str(SECONDS_TO_WAIT), "-K", "-", "-H", "Content-Type: application/json", "--data-binary", "@" + asked, "-o", got, "-w", "%{http_code}", address()],
            input='header = "Authorization: Bearer %s"\n' % key, capture_output=True, text=True)
        if r.returncode != 0:
            return 0, {"error": {"message": r.stderr.strip().replace(key, "[key]")}}
        with open(got, "rb") as f:
            raw = f.read()
    try:
        return int(r.stdout or 0), json.loads(raw)
    except ValueError:
        return int(r.stdout or 0), {"error": {"message": "an answer I could not read"}}


def cost_of(usage):
    """The real cost, from the numbers OpenAI returns with each picture; None if it returned none."""
    if not usage or "output_tokens" not in usage:
        return None
    detail = usage.get("input_tokens_details") or {}
    pictures = detail.get("image_tokens", 0)
    text = detail.get("text_tokens", max(0, usage.get("input_tokens", 0) - pictures))
    return (usage["output_tokens"] * DOLLARS_PER_MILLION_PICTURE_TOKENS_OUT + pictures * DOLLARS_PER_MILLION_PICTURE_TOKENS_IN + text * DOLLARS_PER_MILLION_TEXT_TOKENS_IN) / 1e6


def guess(job):
    out = DOLLARS_PER_PICTURE[SHEET_QUALITY if job["kind"] == "sheet" else QUALITY]
    return out + len(job["attach"]) * DOLLARS_PER_ATTACHED_PICTURE + len(job["prompt"]) / 4 * DOLLARS_PER_MILLION_TEXT_TOKENS_IN / 1e6


def make(job, places, key, background, practice):
    """Makes one picture. Returns (dollars, note); raises Stop for something that would stop every picture."""
    if practice:
        with open(places.attached(job["attach"][0]), "rb") as f:
            save_new(places.returned, job["name"], f.read())
        return 0.0, "practice"
    body = request_body(job, places, background)
    said = ""
    for wait in (0, 15, 45, 90):
        if wait:
            print("      waiting %d seconds, then trying again" % wait, flush=True)
            time.sleep(wait * float(os.environ.get("ANTOGO_PICTURES_TEST_PATIENCE", "1")))
        code, answer = send(body, key)
        error = answer.get("error") if isinstance(answer, dict) else None
        said = str((error or {}).get("message", "")).replace(key, "[key]")[:300]
        kind = str((error or {}).get("code") or "")
        if code == 200 and answer.get("data"):
            data = base64.b64decode(answer["data"][0].get("b64_json") or "")
            if not data.startswith(PNG):
                raise RuntimeError("the answer was not a picture")
            save_new(places.returned, job["name"], data)
            return cost_of(answer.get("usage")), "real cost" if answer.get("usage") else "cost not given"
        if code == 401:
            raise Stop("OpenAI did not accept the key. Make a new one and store it again (START-HERE.md, \"Store the key\").")
        if code == 403:
            raise Stop("OpenAI refused: %s\nYour account may first need \"Organization Verification\" at platform.openai.com, under Settings, Organization." % said)
        if kind == "insufficient_quota" or "billing" in said.lower():
            raise Stop("OpenAI says the account has no credit left. Add credit at platform.openai.com, under Billing. Then run this again: it goes on where it stopped.")
        if code in (400, 404) and ("model" in kind or "model" in said.lower() or "parameter" in said.lower()):
            raise Stop("OpenAI did not accept one of the settings: %s\nSend this line to Claude. Nothing is lost." % said)
        if code not in (0, 408, 409, 429) and code < 500:
            raise RuntimeError(said or "refused, with number %s" % code)
    raise RuntimeError(said or "no answer")


def run(jobs, places, practice, background):
    estimate = sum(guess(j) for j in jobs)
    print("\nTo make now: %d picture%s." % (len(jobs), "" if len(jobs) == 1 else "s"))
    for j in jobs:
        print("  %-28s %s" % (j["name"], j["title"]))
    if practice:
        print("\nThis is practice: nothing is sent and nothing is charged.")
        key = ""
    else:
        key = find_key()
        print("\nExpected cost: about $%.2f. About %d to %d minutes, with nothing for you to do." % (estimate, max(1, round(len(jobs) * 0.5)), len(jobs) * 2))
        print("The part for the pictures you attach is a guess until the first picture is back; then I show the real figure.")
    if input('\nType yes to start: ').strip().lower() != "yes":
        print("Nothing was sent.")
        return False
    spent, known, failed, in_a_row, limit = 0.0, 0, [], 0, estimate * STOP_AND_ASK_AT
    for i, j in enumerate(jobs, 1):
        print("[%d of %d] %s ..." % (i, len(jobs), j["name"]), flush=True)
        began = time.time()
        try:
            dollars, note = make(j, places, key, background, practice)
        except RuntimeError as e:
            failed.append(j["name"]); in_a_row += 1
            write_log(places, [j["name"], "failed", round(time.time() - began), "", str(e)])
            print("      not made: %s" % e)
            if in_a_row == 3:
                raise Stop("Three pictures in a row were not made, so I stopped. Run this again later: it goes on where it stopped.")
            continue
        except Stop as e:
            write_log(places, [j["name"], "stopped", round(time.time() - began), "", str(e).split("\n")[0]])
            raise
        in_a_row = 0
        write_log(places, [j["name"], "made", round(time.time() - began), "" if dollars is None else "%.4f" % dollars, note])
        spent += guess(j) if dollars is None else dollars
        if dollars and not known:
            known = 1
            print("      real cost of this picture: $%.3f (I had expected $%.3f)" % (dollars, guess(j)))
        if not practice and spent > limit and i < len(jobs):
            if input("\nThis has cost $%.2f, more than expected. Type yes to go on: " % spent).strip().lower() != "yes":
                raise Stop("Stopped as you asked. Run this again to go on.")
            limit = spent * 2
    print("\nDone: %d made%s.%s" % (len(jobs) - len(failed), ", %d not made: %s" % (len(failed), ", ".join(failed)) if failed else "", "" if practice else " Cost about $%.2f." % spent))
    return True


def accept(names, places, jobs):
    known = {j["name"] for j in jobs}
    waiting = [n[:-4] for n in sorted(os.listdir(places.returned)) if n.endswith(".png")]
    if names == ["all"]:
        names = [n for n in waiting if n in known]
    for n in names:
        n = n[:-4] if n.endswith(".png") else n
        base = n.rsplit("-", 1)[0] if n.startswith("sheet-") and n[-1].isdigit() else n
        if base not in known:
            raise Stop("I do not know a picture called %s. The names are in the folder \"returned\"." % n)
        if not has(places.returned, n):
            raise Stop("%s.png is not in the folder \"returned\"." % n)
        move_new(os.path.join(places.returned, n + ".png"), places.accepted, base)
        print("accepted: %s" % base)


def redo(name, why, places, jobs):
    if name not in {j["name"] for j in jobs}:
        raise Stop("I do not know a picture called %s." % name)
    if has(places.accepted, name):
        raise Stop("%s is accepted, and I never replace an accepted picture. To make it again, first move it out of the folder \"accepted\" yourself." % name)
    if has(places.returned, name):
        k = 1
        while has(places.rejected, "%s-%d" % (name, k)):
            k += 1
        move_new(os.path.join(places.returned, name + ".png"), places.rejected, "%s-%d" % (name, k))
    if why:
        notes = places.corrections()
        notes.setdefault(name, []).append(why)
        with open(places.notes, "w", encoding="utf-8") as f:
            json.dump(notes, f, indent=1)
    print("%s will be made again the next time you run make_pictures.py." % name)


def show(folder):
    if sys.platform == "darwin":
        subprocess.run(["open", folder])


def next_step(places, m, practice):
    jobs = m["jobs"]
    for j in jobs:
        j["base"] = j["name"]
    # 1. The character sheets, several versions of each, one of which the person chooses.
    sheets = [j for j in jobs if j["kind"] == "sheet" and not has(places.accepted, j["name"])]
    todo = [dict(j, name="%s-%d" % (j["name"], k), title="%s, version %d" % (j["title"], k)) for j in sheets for k in range(1, SHEET_CHOICES + 1) if not has(places.returned, "%s-%d" % (j["name"], k)) and not has(places.returned, j["name"])]
    if todo and not run(todo, places, practice, m["background"]):
        return
    for j in sheets:
        if has(places.returned, j["name"]):
            raise Stop("Look at returned/%s.png. If you like it, type: python3 make_pictures.py accept %s" % (j["name"], j["name"]))
        made = [k for k in range(1, SHEET_CHOICES + 1) if has(places.returned, "%s-%d" % (j["name"], k))]
        if not made:
            raise Stop("There is no version of %s to choose from yet. Run this again." % j["title"])
        show(places.returned)
        answer = input("\n%s. Look at the versions in the folder \"returned\". Type the number of the one you accept (%s), or press Return to decide later: " % (j["title"], ", ".join(map(str, made)))).strip()
        if answer not in map(str, made):
            print("Nothing is accepted yet. Run this again when you have decided. To have new versions, move the old ones out of the folder first.")
            return
        accept(["%s-%s" % (j["name"], answer)], places, jobs)
    # 2. The start pictures. 3. The middle and finish pictures of every exercise whose start is accepted.
    for kind in ("start", "later"):
        left = [j for j in jobs if j["kind"] == kind and not has(places.accepted, j["name"]) and not has(places.returned, j["name"])]
        ready = [j for j in left if all(os.path.exists(places.attached(a)) for a in j["attach"])]
        if ready:
            if not run(ready, places, practice, m["background"]):
                return
        waiting = [j["name"] for j in jobs if j["kind"] == kind and has(places.returned, j["name"])]
        if waiting:
            show(places.returned)
            if kind == "start":
                print("\nLook at the pictures in the folder \"returned\". The middle and finish pictures copy the person, the size and the equipment from these.")
                print("  Accept the good ones:  python3 make_pictures.py accept all      (or name them one by one)")
                print("  Make one again:        python3 make_pictures.py redo %s \"say what is wrong\"" % waiting[0])
                print("Then run python3 make_pictures.py again.")
                if practice and input("\nPractice: type yes to accept them all: ").strip().lower() == "yes":
                    accept(waiting, places, jobs)
                    continue
                return
            print("\nAll pictures that could be made are in the folder \"returned\". Tell Claude that they are ready to be checked.")
            return
        if left and not ready:
            print("\nWaiting for: %s. Accept those start pictures first." % ", ".join(sorted({a.split("/")[1][:-4] for j in left for a in j["attach"] if not os.path.exists(places.attached(a))})))
            return
    print("\nEverything is made and accepted.")


def status(places, jobs):
    for j in jobs:
        n = j["name"]
        s = "accepted" if has(places.accepted, n) else "made, waiting for you" if has(places.returned, n) or has(places.returned, n + "-1") else "to do"
        print("  %-28s %-24s %s" % (n, s, j["title"]))


def main(args):
    if sys.version_info < (3, 8):
        raise Stop("This needs Python 3.8 or newer.")
    m, practice = manifest(), args[:1] == ["practice"]
    if practice:
        args = args[1:]
    places = Places(practice)
    if not args:
        next_step(places, m, practice)
    elif args[0] == "status":
        status(places, m["jobs"])
    elif args[0] == "accept" and len(args) > 1:
        accept(args[1:], places, m["jobs"])
    elif args[0] == "redo" and len(args) > 1:
        redo(args[1], " ".join(args[2:]), places, m["jobs"])
    else:
        print(__doc__)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except Stop as e:
        print("\n%s" % e)
        sys.exit(1)
    except (KeyboardInterrupt, EOFError):
        print("\nStopped. Run this again to go on where it stopped.")
        sys.exit(1)
