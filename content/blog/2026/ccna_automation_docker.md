+++
title = "CCNA Automation 10 - Where apps run, and Docker"
description = "Compare cloud, edge, virtual machines and containers, then read a Dockerfile, build an image and run it."
date = '2026-12-29T04:25:00Z'
draft = false
in_search_index = true

[taxonomies]
categories = ["Programming"]
tags = ["CCNA Automation", "Cisco", "Docker"]

[extra]
search_title = "Docker and Dockerfiles for CCNA Automation"
keycap = "FROM"
author = 'Aito Nakajima'
series = "CCNA Automation"
area = "Apps and security"
+++

An app has to run somewhere: on a server, in a virtual machine, or in a container, in your building or in somebody else's. This guide compares those choices, then builds and runs a container with Docker.

**Exam topics:** 4.1 edge computing, 4.2 deployment models, 4.3 deployment types, 4.6 reading a Dockerfile, and 4.7 using Docker images.

## Where it runs

| Model | What it is | Good for | The catch |
| --- | --- | --- | --- |
| Public cloud | A provider's equipment, shared by many customers | Growing and shrinking quickly, and paying for what you use | Less control, and costs that can surprise you |
| Private cloud | A cloud that only your organisation uses, on your site or hosted for you | Rules about where data is kept, and full control | Only you use it, so you pay for all of it, whoever runs it |
| Hybrid cloud | Private and public clouds, connected so that apps and data can move between them | Keeping some things at home, and using the public cloud for busy times | More to connect, secure and look after |
| Edge | Computing close to where the data is made, such as in a shop, a factory or a vehicle | Fast answers, and places with a poor connection | Many small sites to look after |

### What edge computing gives you

- **Less delay.** The answer doesn't have to travel to a data centre and back.
- **Less traffic.** A camera can send "a person walked past" and not hours of video.
- **It keeps working** when the connection to the cloud is down.
- **Data can stay on the site**, which helps with privacy rules.

## What it runs on

| | Bare metal | Virtual machine | Container |
| --- | --- | --- | --- |
| What it is | An operating system straight on a server | A whole computer in software, with its own operating system | A process kept apart from others, sharing the host's kernel |
| Shares the server through | Nothing. The server is all yours. | A hypervisor | The operating system's kernel |
| What has to start | The server and its operating system | A whole operating system | Only the app |
| What an image holds | | A whole operating system, and the app | The app and what it needs, without a kernel |
| Keeps apps apart | From apps on other servers, completely. Apps on the same server share its operating system. | Strongly | Less than a virtual machine, because the kernel is shared |
| Good for | Top performance, or hardware you need direct access to | Different operating systems on one server | Many copies of small apps, the same everywhere |

A container holds an app and everything it needs, except the kernel. That's why the same one runs the same way on your laptop, in a test and in production.

## Docker's words

- A **Dockerfile** is the recipe, as a text file.
- An **image** is what you build from it. It never changes once it's built.
- A **container** is a running copy of an image. You can have many from one image.
- A **registry** stores images. Docker Hub is the one Docker uses unless you name another.
- A **tag** is a label on an image, usually its version, as in `status:1.0`. Without one, you get `latest`.

## Read a Dockerfile

```dockerfile
FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
ENV PORT=8000
EXPOSE 8000
USER nobody
CMD ["python3", "app.py"]
```

| Instruction | What it does |
| --- | --- |
| `FROM` | The image to start from. It comes first. |
| `WORKDIR` | The directory that later instructions work in. It's made if it isn't there. |
| `COPY` | Copies files from your computer into the image |
| `ADD` | Like `COPY`, but it can also fetch a URL and unpack a local archive |
| `RUN` | Runs a command **while the image is being built** |
| `ENV` | Sets an environment variable |
| `EXPOSE` | Notes which port the app uses. It **doesn't** open it. |
| `USER` | The account that later instructions, and the app, run as |
| `CMD` | The command to run **when a container starts**. You can replace it when you run the container. |
| `ENTRYPOINT` | Also runs at the start, but what you type is added to it, not used in its place |

`RUN` is for building, and `CMD` is for running. That's the pair to be sure of.

Instructions that change files make a **layer**, and Docker keeps each one. When you build again, it reuses layers until it reaches one that's changed, and then does the rest again. That's why `requirements.txt` is copied by itself first: changing your code doesn't install every package again.

A `.dockerignore` file lists what `COPY` should leave out, such as `.git` and `.env`. Never put a secret in an image, because anyone who has the image can read it.

## Use Docker

| Command | What it does |
| --- | --- |
| `docker build -t status:1.0 .` | Builds an image from the `Dockerfile` here, and tags it. The `.` is where the files are. |
| `docker images` | Lists your images |
| `docker pull alpine:3.25` | Gets an image from a registry |
| `docker push you/status:1.0` | Sends one to a registry |
| `docker run IMAGE` | Makes a container and starts it |
| `docker ps` | Lists running containers. `-a` shows stopped ones too. |
| `docker logs web` | Shows what a container has printed |
| `docker exec -it web sh` | Opens a shell in a running container |
| `docker stop web` | Stops it |
| `docker rm web` | Removes a stopped container |
| `docker rmi status:1.0` | Removes an image |

`docker run` has the options you'll use most:

```bash
docker run -d --name web -p 8080:8000 -e SITE=perth -v ./data:/data status:1.0
```

| Option | What it does |
| --- | --- |
| `-d` | Runs in the background |
| `--name web` | Gives the container a name |
| `-p 8080:8000` | Sends port 8080 on your computer to port 8000 in the container |
| `-e SITE=perth` | Sets an environment variable |
| `-v ./data:/data` | Shares a directory, so that its files outlive the container |
| `--rm` | Removes the container when it stops |
| `-it` | Gives you a terminal in it |

For `-p` and `-v`, **your computer's side comes first** and the container's comes second.

Anything written inside a container goes when the container is removed. Keep data that matters in a volume or a shared directory.

## Practice lab

{{ <rhel_lab id="ccnaauto-docker" /> }}

## Test yourself

{{ <quiz id="ccnaauto-docker" /> }}

## Sources

- NIST: [SP 800-145, the definition of cloud computing](https://csrc.nist.gov/pubs/sp/800/145/final)
- NIST: [SP 800-190, container security](https://csrc.nist.gov/pubs/sp/800/190/final)
- Docker: [the Dockerfile reference](https://docs.docker.com/reference/dockerfile/) and [docker run](https://docs.docker.com/reference/cli/docker/container/run/)
- Docker: [how the build cache works](https://docs.docker.com/build/cache/)

Next: [DevOps and CI/CD](@/blog/2026/ccna_automation_cicd.md).
