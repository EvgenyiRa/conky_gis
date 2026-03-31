FROM ubuntu:22.04
WORKDIR /app
# 1. Установка зависимостей
RUN apt-get update && apt-get install -y \
    curl \
    lm-sensors \
    && rm -rf /var/lib/apt/lists/*

# 2. Установка Node.js
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && \
    apt-get install -y nodejs

ENV NODE_ENV=development

#npm ci --prefer-offline; 
#CMD ["sh", "-c", "node --inspect=0.0.0.0:1300 index.js"]
CMD ["sh", "-c", "node index.js"]
