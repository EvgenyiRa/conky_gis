#!/bin/bash
GIT_REDIRECT_STDERR="2>&1"
PROJECT_NAME="conky_nodejs"
PROJECT_PATH=$(pwd)
DOCKERFILE_DEST="$PROJECT_PATH/Dockerfile"

# Собираем Docker образ (если есть Dockerfile)
if [ -f "$DOCKERFILE_DEST" ]; then
    echo "Сборка Docker образа для проекта $PROJECT_NAME..."
    # Переходим в директорию проекта
    # Останавливаем и удаляем старый контейнер, если он существует
    if [ "$(docker ps -a -q -f name=$PROJECT_NAME)" ]; then
        echo "Остановка и удаление существующего контейнера $PROJECT_NAME..."
        docker stop "$PROJECT_NAME" 2>/dev/null
        docker rm "$PROJECT_NAME" 2>/dev/null
    fi
    # Удаляем старый образ, если он существует
    if [ "$(docker images -q $PROJECT_NAME)" ]; then
        echo "Удаление существующего образа $PROJECT_NAME..."
        docker rmi "$PROJECT_NAME" 2>/dev/null
    fi
    echo "Сборка образа $PROJECT_NAME..."                
    docker build -t "$PROJECT_NAME" .
    if [ $? -eq 0 ]; then
        # Запускаем контейнер
        echo "Запуск контейнера $PROJECT_NAME..."    
        VOLUME_D="--mount type=bind,source=${PROJECT_PATH}/src,target=/app"
        opSize=2000;
        cpusCount=2;
        docker run --name "$PROJECT_NAME" \
            --privileged \
            --network host \
            -v /sys/class/hwmon:/sys/class/hwmon:ro \
            -v /etc/sensors3.conf:/etc/sensors3.conf:ro \
            -v /etc/sensors.conf:/etc/sensors.conf:ro \
            --env NODE_OPTIONS= \
            ${VOLUME_D:+$VOLUME_D} \
            --restart unless-stopped \
            -m ${opSize}m --cpus ${cpusCount} \
            -d "$PROJECT_NAME";

        if [ $? -eq 0 ]; then
            echo "Контейнер $PROJECT_NAME успешно запущен"
            # Показываем статус контейнера
            echo "Статус контейнера:"
            docker ps -f name=$PROJECT_NAME
        else
            echo "Ошибка при запуске контейнера $PROJECT_NAME"
        fi
    else
        echo "Ошибка при сборке Docker образа для $PROJECT_NAME"
    fi
fi    