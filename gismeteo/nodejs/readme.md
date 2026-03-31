перед запуском контейнера необходимо на хосте установить 
sudo apt-get install -y lm-sensors
sudo sensors-detect --auto
Это создаст файл конфигурации /etc/sensors3.conf (или /etc/sensors.conf) на вашей хост-машине,
который будет использоваться в контйнере